"""Build openapi.json from the pinned sonos-api-docs discovery snapshots."""
from collections import defaultdict
import json
from pathlib import Path
import re
import sys

revision = "ece20b10b007af68df6f10087f855b5d13773720"
directory = "generator/sonos-docs/data"
source = Path(sys.argv[1]) / directory
base = f"https://github.com/svrooij/sonos-api-docs/blob/{revision}/{directory}/"
bounds = {
    "i2": (-32768, 32767), "ui2": (0, 65535),
    "i4": (-2147483648, 2147483647), "ui4": (0, 4294967295),
}
opaque_fields = re.compile(
    r'(?:URI|URIs|URL|Metadata)$|^(?:CurrentTagValue|NewTagValue|Elements|QueueOwnerContext|'
    r'(?:Current|New)?TransportSettings|StreamRestartState|CurrentSourceState|CurrentVLIState|'
    r'SleepTimerState|AlarmState|(?:Current(?:AVT|Queue))?TrackList|'
    r'(?:Desired|Current)Configuration|UpdateItem|Result)$',
    re.I,
)


def schema(variable):
    kind = variable["dataType"]
    if kind in bounds:
        low, high = bounds[kind]
        return {"type": "integer", "minimum": low, "maximum": high}
    if kind == "boolean":
        return {"type": "boolean"}
    if kind != "string":
        raise ValueError(f"Unrecognised Sonos type: {kind}")
    return {"type": "string"}


samples = defaultdict(list)
files = sorted(source.glob("sonos-*.json"))
if len(files) != 18:
    raise ValueError("Review the number of Sonos discovery snapshots.")
for file in files:
    speaker = json.loads(file.read_text())
    for service in speaker["services"]:
        variables = {row["name"]: row for row in service["stateVariables"]}
        for action in service["actions"]:
            samples[service["name"], action["name"]].append((file.name, service, action, variables))


def fields(examples, direction):
    signatures = [
        {row["name"]: schema(variables[row["relatedStateVariableName"]]) for row in action.get(direction, [])}
        for _, _, action, variables in examples
    ]
    # The longest observed signature preserves argument order. A field absent
    # on a model can be left out on that model.
    all_fields = max(signatures, key=len).copy()
    required = set(all_fields)
    for signature in signatures:
        required.intersection_update(signature)
        for name, kind in signature.items():
            if all_fields.get(name) != kind:
                raise ValueError(f"Review the variants of {name}.")
    for name, kind in all_fields.items():
        # An opaque SOAP string can contain URLs or embedded XML with credentials.
        if opaque_fields.search(name):
            kind["writeOnly" if direction == "inputs" else "x-sensitive"] = True
    return all_fields, [name for name in all_fields if name in required]


paths = {}
for (name, action), examples in sorted(samples.items()):
    controls = {(service["controlURL"], service["serviceType"]) for _, service, _, _ in examples}
    if len(controls) != 1:
        raise ValueError(f"Multiple SOAP targets for {name}/{action}")
    target, namespace = controls.pop()
    arguments, required = fields(examples, "inputs")
    output, _ = fields(examples, "outputs")
    group = name
    if name == "ZoneGroupTopology":
        if action in {"BeginSoftwareUpdate", "CheckForUpdate"}:
            group = "SoftwareUpdates"
        if action.startswith("Report") or action == "SubmitDiagnostics":
            group = "Diagnostics"
    if name == "SystemProperties" and action == "DoPostUpdateTasks":
        group = "SoftwareUpdates"
    label = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", action)
    label = re.sub(r"([A-Z])([A-Z][a-z])", r"\1 \2", label)
    if action == "StartAutoplay":
        label = "Play a supplied media link automatically"
    operation = {
        "operationId": f"{name}_{action}",
        "summary": label,
        "description": "A local SOAP action. Availability depends on the speaker model and software.",
        "tags": [group],
        "x-sonos-soap": {"path": target, "namespace": namespace},
        "x-source": [file for file, *_ in examples],
        "parameters": [{
            "name": "speaker",
            "in": "query",
            "required": True,
            "description": "A connected speaker's room name or ID from sonos_list_players.",
            "schema": {"type": "string", "maxLength": 200},
        }],
        "responses": {
            "200": {"description": "SOAP response arguments", "content": {"application/json": {
                "schema": {"type": "object", "properties": output}
            }}}
        },
    }
    if arguments:
        operation["requestBody"] = {
            "required": bool(required),
            "content": {"application/json": {
                "schema": {"type": "object", "properties": arguments, "required": required}
            }},
        }
    paths[f"/soap/{name}/{action}"] = {"post": operation}
if len(paths) != 207:
    raise ValueError("Review the number of Sonos actions.")

document = {
    "openapi": "3.1.0",
    "info": {
        "title": "Sonos local SOAP actions",
        "version": revision,
        "description": "The OpenAPI paths represent SOAP actions. x-sonos-soap gives the actual control path and namespace. Each x-source filename is relative to the pinned discovery directory in externalDocs.",
    },
    "externalDocs": {"url": base.replace("/blob/", "/tree/")},
    "paths": paths,
}
Path(__file__).with_name("openapi.json").write_text(json.dumps(document, indent=2) + "\n")
