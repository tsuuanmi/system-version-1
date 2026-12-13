/** The `check-run` Artifact kinds and their schemas, as `@system/verifiers` records them, for a test of a lower package that reads a stored check run (Attempt's failure files) without importing the verifiers itself. */
export { CHECK_OUTPUT_KIND, CHECK_RUN_KIND, CHECK_RUN_V2_KIND, checkRunSchema, checkRunV2Schema } from '../../verifiers/src/checks.ts'
