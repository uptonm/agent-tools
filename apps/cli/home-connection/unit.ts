import { CLI_FILE, SERVICE, USER, USER_FOLDER } from "./names";

/**
 * The service. docs/setup.md has the same text, for the way by hand. Don't give
 * it a writable path under the user's folder: `agent-tools upgrade` runs as root
 * and trusts the login there.
 */
export const UNIT = `[Unit]
Description=agent-tools serve
Wants=network-online.target
After=network-online.target

[Service]
User=${USER}
Environment=HOME=${USER_FOLDER}
ExecStart=${CLI_FILE} serve
Restart=always
RestartSec=5
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
`;

export const UNIT_NAME = `${SERVICE}.service`;
