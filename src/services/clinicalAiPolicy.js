// Research tools are confined to development and dedicated synthetic builds.
// Enabling online features here never overrides the server's approval check.
export const researchTools = import.meta.env.DEV || import.meta.env.VITE_SYNTHETIC_TRIAL === '1';
export const onlineClinicalAi = researchTools || import.meta.env.VITE_CLINICAL_AI_ENABLED === '1';
