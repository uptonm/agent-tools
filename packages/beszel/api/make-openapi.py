"""Build openapi.json from a checkout of Beszel v0.21.2."""
import json
from pathlib import Path
import re
import sys

source = Path(sys.argv[1])
base = "https://github.com/henrygd/beszel/blob/v0.21.2/"
hub = "internal/hub/api.go"
rules = "internal/hub/collections.go"
snapshot = "internal/migrations/0_collections_snapshot_0_20_0.go"
records = "https://pocketbase.io/docs/api-records/"
paths = {}


def param(name, kind="string", required=False, at="query"):
    return {"name": name, "in": at, "required": required, "schema": {"type": kind}}


def field(kind, **extra):
    return {"type": kind, **extra}


def call(method, path, title, group, origin, params=(), fields=None, required=()):
    operation = {
        "summary": title,
        "tags": [group],
        "x-source": origin,
        "parameters": list(params),
        "responses": {"200": {"description": "Successful response"}},
    }
    if fields is not None:
        operation["requestBody"] = {
            "required": bool(required),
            "content": {
                "application/json": {
                    "schema": {
                        "type": "object",
                        "properties": fields,
                        "required": list(required),
                    }
                }
            },
        }
    paths.setdefault(path, {})[method.lower()] = operation


system = param("system", required=True)
health = "hub"
access = "access"
alerts = "alerts"
notice = "notifications"
disks = "disks"
services = "services"
containers = "containers"
custom = {
    ("POST", "/create-user"): ("Create the first user", access),
    ("GET", "/first-run"): ("Get first-run status", health),
    ("GET", "/info"): ("Get the hub version and its public key", health),
    ("GET", "/getkey"): ("Get the hub public key", access),
    ("GET", "/update"): ("Check for a hub update", health),
    ("POST", "/test-notification"): ("Send a test notification", notice),
    ("GET", "/heartbeat-status"): ("Get outbound heartbeat status", notice),
    ("POST", "/test-heartbeat"): ("Send a test heartbeat", notice),
    ("GET", "/config-yaml"): ("Export hub configuration", access),
    ("GET", "/agent-connect"): ("Connect an agent by WebSocket", access),
    ("GET", "/universal-token"): ("Manage the universal agent token", access),
    ("POST", "/universal-token"): ("Manage the universal agent token", access),
    ("POST", "/user-alerts"): ("Save user alerts across systems", alerts),
    ("DELETE", "/user-alerts"): ("Delete user alerts across systems", alerts),
    ("POST", "/smart/refresh"): ("Refresh saved SMART data", disks),
    ("POST", "/zfs/refresh"): ("Refresh saved ZFS data", disks),
    ("GET", "/systemd/info"): ("Get details of a monitored service", services),
    ("GET", "/systemd/logs"): ("Get logs of a monitored service", services),
    ("GET", "/package-updates"): ("Get pending package updates", services),
    ("GET", "/containers/logs"): ("Get container logs", containers),
    ("GET", "/containers/info"): ("Get container details", containers),
}
query = {
    "/systemd/info": [system, param("service", required=True)],
    "/systemd/logs": [system, param("service", required=True)],
    "/package-updates": [system],
    "/smart/refresh": [system],
    "/zfs/refresh": [system],
    "/containers/logs": [system, param("container", required=True)],
    "/containers/info": [system, param("container", required=True)],
    "/universal-token": [param("token"), param("enable", "integer"), param("permanent", "integer")],
}
alert_fields = {
    "name": field("string"),
    "systems": field("array", items=field("string")),
}
bodies = {
    ("POST", "/user-alerts"): (
        {**alert_fields, "min": field("integer"), "value": field("number"), "overwrite": field("boolean")},
        ["name", "systems"],
    ),
    ("DELETE", "/user-alerts"): (alert_fields, ["name", "systems"]),
    ("POST", "/test-notification"): ({"url": field("string", writeOnly=True)}, ["url"]),
    ("POST", "/universal-token"): (
        {"token": field("string", writeOnly=True), "enable": field("integer"), "permanent": field("integer")},
        [],
    ),
}

hub_source = (source / hub).read_text()
routes = re.findall(r'api(?:Auth|NoAuth)\.(GET|POST|PATCH|DELETE|PUT)\("([^"]+)"', hub_source)
if set(routes) != custom.keys():
    raise ValueError("Beszel's custom routes changed. Review their descriptions.")
for method, route in routes:
    title, tag = custom[method, route]
    fields, required = bodies.get((method, route), (None, ()))
    call(method, "/api/beszel" + route, title, tag, base + hub, query.get(route, ()) if method != "POST" or route != "/universal-token" else (), fields, required)

collection_names = {
    "alerts": ("alert", "alerts", alerts),
    "alerts_history": ("alert history entry", "alert history", alerts),
    "containers": ("container", "containers", containers),
    "container_stats": ("container statistics record", "container statistics", containers),
    "fingerprints": ("agent fingerprint", "agent fingerprints", access),
    "network_monitor_stats": ("network statistics record", "network check statistics", "network"),
    "network_monitors": ("network check", "network checks", "network"),
    "quiet_hours": ("quiet period", "quiet periods", alerts),
    "smart_devices": ("SMART device", "SMART devices", disks),
    "system_details": ("system details record", "system details", "systems"),
    "system_stats": ("system statistics record", "system statistics", "systems"),
    "systemd_services": ("monitored service", "monitored services", services),
    "systems": ("system", "systems", "systems"),
    "universal_tokens": ("universal token", "universal tokens", access),
    "user_settings": ("user settings record", "user settings", notice),
    "users": ("user", "users", access),
    "zfs_pools": ("ZFS pool", "ZFS pools", disks),
}
snapshot_text = (source / snapshot).read_text().replace('` + "`" + `', '`')
collections = json.loads(re.search(r'jsonData := `(\[.*?\])`\s*\n', snapshot_text, re.S)[1])
collections = {item["name"]: item for item in collections if not item["name"].startswith("_")}
if collections.keys() != collection_names.keys():
    raise ValueError("Beszel's collections changed. Review their groups.")

rules_source = (source / rules).read_text()
verbs = ["list", "view", "create", "update", "delete"]
enabled = {
    name: {verb for verb in verbs if collection[verb + "Rule"] is not None}
    for name, collection in collections.items()
}
for names, block in re.findall(
    r'applyCollectionRules\(app, \[\]string\{([^}]+)\}, collectionRules\{([^}]+)\}', rules_source
):
    for name in re.findall(r'"([^"]+)"', names):
        enabled[name] = set(re.findall(r'(\w+):\s*&\w+', block))

# These migrations add writable network-check options after the snapshot.
network_fields = {
    "server": ("text", "1790273174_network_monitor_server.go"),
    "skipTlsVerify": ("bool", "1790964708_network_monitor_skip_tls_verify.go"),
}
for name, (kind, migration) in network_fields.items():
    origin = "internal/migrations/" + migration
    if f'Name: "{name}"' not in (source / origin).read_text():
        raise ValueError(f"Review Beszel's {name} field.")
    collections["network_monitors"]["fields"].append({"name": name, "type": kind})

types = {
    "text": "string", "bool": "boolean", "number": "number",
    "select": "string", "date": "string", "json": "object", "relation": "string",
}
page = [param("page", "integer"), param("perPage", "integer"), param("skipTotal", "boolean")]
record_id = [param("id", required=True, at="path")]
rule_routes = {
    "list": ("GET", "", "List"),
    "view": ("GET", "/{id}", "Get"),
    "create": ("POST", "", "Create"),
    "update": ("PATCH", "/{id}", "Update"),
    "delete": ("DELETE", "/{id}", "Delete"),
}
for name, (singular, plural, tag) in collection_names.items():
    for verb in verbs:
        if verb not in enabled[name]:
            continue
        method, suffix, title = rule_routes[verb]
        group = access if name == "systems" and verb in {"create", "update", "delete"} else tag
        fields = None
        required = []
        if verb in {"create", "update"}:
            fields = {}
            for row in collections[name]["fields"]:
                key, kind = row["name"], row["type"]
                if row.get("system") or row.get("hidden") or key in {"created", "updated"}:
                    continue
                schema = field(types[kind])
                if row.get("maxSelect", 1) > 1:
                    schema = field("array", items=schema)
                if (name, key) in {("user_settings", "settings"), ("network_monitors", "target")}:
                    schema["writeOnly"] = True
                fields[key] = schema
                if verb == "create" and row.get("required"):
                    required.append(key)
        params = page if verb == "list" else record_id if suffix else ()
        origin = [base + rules, base + snapshot, records]
        if name == "network_monitors":
            origin += [base + "internal/migrations/" + f for _, f in network_fields.values()]
        summary = f"{title} {plural if verb == 'list' else singular}"
        if name == "fingerprints" and verb == "delete":
            summary = "Remove an agent's access by fingerprint"
        call(method, f"/api/collections/{name}/records{suffix}", summary, group, origin, params, fields, required)

document = {
    "openapi": "3.1.0",
    "info": {
        "title": "Beszel Hub API",
        "version": "0.21.2",
        "description": "Beszel's own routes and collection rules for regular users. Superuser-only PocketBase and authentication endpoints are outside this snapshot.",
    },
    "externalDocs": {"url": base + hub},
    "paths": paths,
}
Path(__file__).with_name("openapi.json").write_text(json.dumps(document, indent=2) + "\n")
