import type { MerraModule } from "../core/types.js";
import { coreModule } from "./core/index.js";
import { welcomeModule } from "./welcome/index.js";

export const modules: MerraModule[] = [coreModule, welcomeModule];
