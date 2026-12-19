import type { Router } from 'express';

/**
 * Contract every business module implements.
 * Adding a new module (e.g. "Projects") = create a folder that exports
 * one AppModule and add it to src/modules/index.ts. Nothing else changes.
 */
export interface AppModule {
  name: string;          // e.g. 'crm' – also the permission prefix (crm:read, crm:write)
  basePath: string;      // e.g. '/crm'
  router: Router;
  registerEvents?: () => void; // subscribe to other modules' events
}
