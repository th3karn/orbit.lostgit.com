#!/usr/bin/env node
import { runCli } from "./index.js";

const controller = new AbortController();

const handleSigint = () => {
  controller.abort();
};

process.on("SIGINT", handleSigint);
process.on("SIGTERM", handleSigint);

const result = await runCli(process.argv.slice(2), undefined, controller.signal);

process.off("SIGINT", handleSigint);
process.off("SIGTERM", handleSigint);

process.exit(result.exitCode);
