import type { DefaultSession } from "next-auth";
import type { Role } from "@prisma/client";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: Role;
      tenantIds: string[];
      viewOnly: boolean;
      /** Platform denetçisi: yalnızca Paylaşımlar + üye olduğu markalar. */
      reviewer: boolean;
    } & DefaultSession["user"];
  }

  interface User {
    role: Role;
    tenantIds: string[];
    viewOnly: boolean;
    reviewer: boolean;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: Role;
    tenantIds?: string[];
    viewOnly?: boolean;
    reviewer?: boolean;
  }
}
