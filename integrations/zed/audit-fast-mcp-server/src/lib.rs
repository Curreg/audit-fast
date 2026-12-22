use zed_extension_api::{self as zed, Command, ContextServerId, Project, Result};

const PACKAGE_NAME: &str = "@curreg/audit-fast-mcp-server";
const SERVER_PATH: &str = "node_modules/@curreg/audit-fast-mcp-server/bin/audit-fast-mcp.mjs";

struct AuditFastExtension;

impl zed::Extension for AuditFastExtension {
    fn new() -> Self {
        Self
    }

    fn context_server_command(
        &mut self,
        _context_server_id: &ContextServerId,
        _project: &Project,
    ) -> Result<Command> {
        let server_path = std::env::current_dir()
            .map_err(|err| format!("failed to resolve extension working directory: {err}"))?
            .join(SERVER_PATH);

        let local_exists = server_path.exists();

        match zed::npm_package_latest_version(PACKAGE_NAME) {
            Ok(latest_version) => {
                if zed::npm_package_installed_version(PACKAGE_NAME)?.as_ref()
                    != Some(&latest_version)
                {
                    zed::npm_install_package(PACKAGE_NAME, &latest_version)?;
                }
            }
            Err(err) => {
                if !local_exists {
                    return Err(format!(
                        "Could not fetch '{PACKAGE_NAME}' from npm ({err}). Publish '{PACKAGE_NAME}' to npm or stage it locally at '{}' for dev testing.",
                        server_path.display()
                    ));
                }
            }
        }

        if !server_path.exists() {
            return Err(format!(
                "MCP server entrypoint not found at '{}'.",
                server_path.display()
            ));
        }

        Ok(Command {
            command: zed::node_binary_path()?,
            args: vec![server_path.to_string_lossy().into_owned()],
            env: Vec::new(),
        })
    }
}

zed::register_extension!(AuditFastExtension);
