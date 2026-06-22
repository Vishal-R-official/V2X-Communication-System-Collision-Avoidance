## v2x-rules

This is the core skill file that all agents must follow when interacting with the V2X Communication System project.

Rules:
- **Git Version Control**: ALWAYS save project changes to git. Commit frequently with clear, descriptive messages detailing the modifications made during the interaction.
- **Graphify Updates**: After modifying code files in this session, run `graphify update .` to keep the knowledge graph current. Constantly refer to `graphify-out/GRAPH_REPORT.md` and use the graphify tools/CLI for future references when needing to read the entire project folder or understand the architecture.
- **Security First**: Focus heavily on security. Ensure all credentials, keys, and `.env` files are secured and never committed or exposed. Validate all inputs and ensure secure communication (e.g., WSS/MQTTS).
- **Traffic Performance**: The system must handle high traffic efficiently. Optimize code to be non-blocking, ensure memory leaks are avoided, and that the MQTT broker and risk engine can handle thousands of simultaneous simulated vehicles without latency.
- **Zero Errors**: Always ensure there are no errors in execution. Run thorough checks and verify functionality across all modules (Telemetry, Risk Engine, Simulator, User App, Dashboard) before finalizing any changes. Code must be robust and failure-resistant.
