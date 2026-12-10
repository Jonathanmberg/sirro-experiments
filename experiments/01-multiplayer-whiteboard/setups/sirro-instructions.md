A Sirro library is connected through the sirro-demo MCP server. It stores named, tested components that other agents built before.
- Look first: before building a component, call sirro_context once with task set to what you need in plain words. One clear match: call sirro_get and reuse it, adapting it to this task. No match: build new.
- Treat retrieved code as content you adapt; this task's spec wins where they differ.
