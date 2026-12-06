/* Os mesmos contratos são executados contra PostgreSQL real em WebAssembly. */
require("./helpers/runtime-contract.cjs").registerRuntimeTests("postgres");
