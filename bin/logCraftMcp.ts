#!/usr/bin/env bun
import { serve } from "../src/mcp"
import { useTools } from "../src/setup/tools"

useTools()

serve().catch((error: Error) => {
  process.stderr.write(`log-craft mcp: ${error.message}\n`)
  process.exit(1)
})
