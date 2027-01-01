import type { MerraModule } from "../core/types.js";
import { coreModule } from "./core/index.js";
import { welcomeModule } from "./welcome/index.js";
import { rolehubModule } from "./rolehub/index.js";
import { guideModule } from "./guide/index.js";
import { ticketsModule } from "./tickets/index.js";
import { utilitiesModule } from "./utilities/index.js";
import { boosterModule } from "./booster/index.js";
import { profilesModule } from "./profiles/index.js";
import { giveawaysModule } from "./giveaways/index.js";
import { showcaseModule } from "./showcase/index.js";
import { communityModule } from "./community/index.js";
import { announcementsModule } from "./announcements/index.js";
import { tempvoiceModule } from "./tempvoice/index.js";
import { levelingModule } from "./leveling/index.js";
import { musicModule } from "./music/index.js";
import { moderationModule } from "./moderation/index.js";
import { stafftrackModule } from "./stafftrack/index.js";
import { recruitmentModule } from "./recruitment/index.js";
import { partnershipModule } from "./partnership/index.js";
import { invitesModule } from "./invites/index.js";

export const modules: MerraModule[] = [
  coreModule,
  welcomeModule,
  rolehubModule,
  guideModule,
  ticketsModule,
  utilitiesModule,
  boosterModule,
  profilesModule,
  giveawaysModule,
  showcaseModule,
  communityModule,
  announcementsModule,
  tempvoiceModule,
  levelingModule,
  musicModule,
  moderationModule,
  stafftrackModule,
  recruitmentModule,
  partnershipModule,
  invitesModule,
];

