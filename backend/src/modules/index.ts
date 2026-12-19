import type { AppModule } from '../core/module.js';
import { usersModule } from './users/index.js';
import { crmModule } from './crm/index.js';
import { recruitmentModule } from './recruitment/index.js';
import { financeModule } from './finance/index.js';
import { erpModule } from './erp/index.js';

// Module registry. To add a new business domain, add one line here.
export const modules: AppModule[] = [usersModule, crmModule, recruitmentModule, financeModule, erpModule];
