"""Build openapi.json from the JSON, badge and push routes of Uptime Kuma 2.5.13."""
import json
from pathlib import Path
import re
import sys

server = Path(sys.argv[1]) / "server"
base = "https://github.com/louislam/uptime-kuma/blob/2.5.13/server/"
api_router = "routers/api-router.js"
page_router = "routers/status-page-router.js"

badge_common = "label style"
badge_colors = "labelPrefix labelSuffix prefix suffix labelColor"
timing = f"{badge_common} {badge_colors} color value"
routes = {
    "/api/entry-page": ("Get the entry page", "pages", ""),
    "/api/push/:pushToken": ("Record a push heartbeat", "push", "msg ping status"),
    "/api/badge/:id/status": ("Get a status badge", "badges", f"{badge_common} upLabel downLabel pendingLabel maintenanceLabel upColor downColor pendingColor maintenanceColor value"),
    "/api/badge/:id/uptime/:duration?": ("Get an uptime badge", "badges", timing),
    "/api/badge/:id/ping/:duration?": ("Get a ping badge", "badges", timing),
    "/api/badge/:id/avg-response/:duration?": ("Get an average response badge", "badges", timing),
    "/api/badge/:id/cert-exp": ("Get a certificate expiry badge", "badges", f"{badge_common} {badge_colors} date upColor warnColor downColor warnDays downDays value"),
    "/api/badge/:id/response": ("Get a response time badge", "badges", timing),
    "/api/status-page/:slug": ("Get a status page", "pages", ""),
    "/api/status-page/heartbeat/:slug": ("Get public monitor heartbeats", "pages", ""),
    "/api/status-page/:slug/manifest.json": ("Get a status page's manifest", "pages", ""),
    "/api/status-page/:slug/incident-history": ("Get a status page's incident history", "pages", "cursor"),
    "/api/status-page/:slug/badge": ("Get an overall status page badge", "badges", f"{badge_common} upColor downColor partialColor maintenanceColor"),
}


def param(name, at="query"):
    schema = {
        "type": "integer" if name == "id" else "string",
    }
    if name == "pushToken":
        schema["writeOnly"] = True
    if name == "duration":
        schema["description"] = "Start with the number of hours. For uptime and ping use the server's duration format, such as 24h."
    return {"name": name, "in": at, "required": at == "path", "schema": schema}


paths = {}
compiled = set()
for source in [api_router, page_router]:
    text = (server / source).read_text()
    for handler, route in re.findall(r'router\.(get|all)\("(/api/[^"]+)"', text):
        title, group, query = routes[route]
        compiled.add(route)
        variants = [route]
        if route.endswith("?"):
            variants = [route.removesuffix("/:duration?"), route.removesuffix("?")]
        for variant in variants:
            variables = re.findall(r':(\w+)', variant)
            path = re.sub(r':(\w+)', r'{\1}', variant)
            summary = title
            if "duration" in variables:
                summary += " for a duration"
            media = "image/svg+xml" if group == "badges" else "application/json"
            operation = {
                "summary": summary,
                "tags": [group],
                "x-source": base + source,
                "parameters": [param(name, "path") for name in variables] + [param(name) for name in query.split()],
                "responses": {"200": {"description": "Successful response", "content": {media: {"schema": {"type": "string" if group == "badges" else "object"}}}}},
            }
            if handler == "all":
                operation["description"] = "The source registers all HTTP methods. The GET form is inventoried here and excluded from tools."
            paths[path] = {"get": operation}
if compiled != routes.keys():
    raise ValueError("Uptime Kuma's routes changed. Review the description.")

document = {
    "openapi": "3.1.0",
    "info": {
        "title": "Uptime Kuma HTTP API",
        "version": "2.5.13",
        "description": "JSON, push and badge routes. The three optional duration segments have separate OpenAPI paths. The web UI, RSS, setup and separate Prometheus exporter are outside this API inventory. Socket.IO commands need a live session and are outside this description.",
    },
    "externalDocs": {"url": base + api_router},
    "paths": paths,
}
Path(__file__).with_name("openapi.json").write_text(json.dumps(document, indent=2) + "\n")

commands = set()
for source in [server / "server.js", *sorted((server / "socket-handlers").glob("*.js"))]:
    text = source.read_text()
    commands.update(re.findall(r'socket\.on\("([^"]+)"', text))
    prefix = re.search(r'const prefix = "([^"]+)";', text)
    if prefix:
        commands.update(prefix[1] + action for action in re.findall(r'socket\.on\(prefix \+ "([^"]+)"', text))
print("Socket.IO commands outside the description:")
print("\n".join(sorted(commands)))
