import { Controller, Get, type DynamicModule, Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { APP_CONFIG, type AppConfig } from "./config.js";
import { PrismaService } from "./common/prisma.service.js";
import { ErrorsFilter } from "./common/errors.filter.js";
import { AuthService } from "./auth/auth.service.js";
import { AuthGuard, Public } from "./auth/auth.guard.js";
import { DevAuthController } from "./auth/dev-auth.controller.js";
import { TenantGuard } from "./tenancy/tenant.guard.js";
import { AuditService } from "./audit/audit.service.js";
import { AuditController } from "./audit/audit.controller.js";
import { MeController } from "./me/me.controller.js";
import { CompaniesController } from "./companies/companies.controller.js";
import { FarmsController } from "./farms/farms.controller.js";
import { MembersController } from "./members/members.controller.js";
import { CATALOG_CONTROLLERS } from "./catalog/catalog.js";
import { PurchasesController } from "./purchases/purchases.controller.js";
import { StockController } from "./stock/stock.controller.js";
import { RefuelingsController } from "./refuelings/refuelings.controller.js";
import { ReportsController } from "./reports/reports.controller.js";
import { StockService } from "./operation/stock.service.js";
import { RefuelingService } from "./refuelings/refueling.service.js";
import { ConnectController } from "./connect/connect.controller.js";
import { ConnectService } from "./connect/connect.service.js";
import { DecimalInterceptor } from "./common/decimal.interceptor.js";

@Controller("health")
class HealthController {
  @Public()
  @Get()
  health() { return { status: "ok" }; }
}

@Module({})
export class AppModule {
  static forRoot(cfg: AppConfig): DynamicModule {
    return {
      module: AppModule,
      controllers: [
        HealthController, MeController, CompaniesController, FarmsController, MembersController, AuditController,
        ...CATALOG_CONTROLLERS, PurchasesController, StockController, RefuelingsController, ReportsController, ConnectController,
        ...(cfg.auth.devLogin ? [DevAuthController] : []),
      ],
      providers: [
        { provide: APP_CONFIG, useValue: cfg },
        PrismaService, AuthService, AuditService, StockService, RefuelingService, ConnectService,
        // ordem importa: autenticação, depois empresa/permissão
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: TenantGuard },
        { provide: APP_FILTER, useClass: ErrorsFilter },
        { provide: APP_INTERCEPTOR, useClass: DecimalInterceptor },
      ],
    };
  }
}
