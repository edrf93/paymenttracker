# Monetix Payment Tracker

## Overview

Monetix Payment Tracker is an internal web application for managing client payments for ad networks. It allows users to track monthly revenue from 100+ clients, manage payment thresholds, handle invoice uploads, and monitor payment statuses. The application uses Replit Auth for authentication and PostgreSQL for data persistence.

## Recent Changes (January 2026)

- Updated branding to Monetix with custom logo
- Replaced Replit Auth with internal email/password authentication
- Users are created manually in database using `npx tsx scripts/create-user.ts <email> <password> [firstName] [lastName]`
- Simplified landing page with login form for internal use only
- Added month/year selector to dashboard for viewing monthly payments
- Fixed payment status logic: "Ready to Pay" requires BOTH payment term elapsed AND threshold met by eligible revenues only

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React with TypeScript
- **Routing**: Wouter (lightweight React router)
- **State Management**: TanStack React Query for server state
- **UI Components**: shadcn/ui component library built on Radix UI primitives
- **Styling**: Tailwind CSS with CSS variables for theming (light/dark mode support)
- **Forms**: React Hook Form with Zod validation
- **Build Tool**: Vite

The frontend follows a page-based structure with shared components. Key pages include Dashboard, Clients list, Client detail, and Settings. The application uses a sidebar layout for authenticated users and a landing page for unauthenticated visitors.

### Backend Architecture
- **Framework**: Express.js with TypeScript
- **Database ORM**: Drizzle ORM with PostgreSQL
- **Authentication**: Replit Auth (OpenID Connect) with Passport.js
- **Session Storage**: PostgreSQL-backed sessions via connect-pg-simple
- **File Uploads**: Multer for invoice file handling
- **API Design**: RESTful endpoints under `/api/*` prefix

The server uses a storage abstraction layer (`IStorage` interface) for database operations, making it easy to swap implementations if needed.

### Data Models
- **Users**: Managed by Replit Auth with session storage
- **Clients**: Company information, bank details, payment terms, minimum thresholds
- **Revenues**: Monthly revenue entries per client with invoice tracking and payment status

### Shared Code
The `shared/` directory contains:
- Database schema definitions (Drizzle tables)
- Zod validation schemas
- API route definitions with type-safe request/response schemas
- Common types used by both frontend and backend

### Development vs Production
- Development: Vite dev server with HMR, proxied through Express
- Production: Vite builds static assets, Express serves them from `dist/public`
- Build process uses esbuild for server bundling with selective dependency bundling

## External Dependencies

### Database
- **PostgreSQL**: Primary data store via `DATABASE_URL` environment variable
- **Drizzle ORM**: Schema management and migrations (`drizzle-kit push` for schema sync)

### Authentication
- **Replit Auth**: OpenID Connect provider (requires `ISSUER_URL`, `REPL_ID`, `SESSION_SECRET`)
- Sessions stored in PostgreSQL `sessions` table

### File Storage
- Invoice uploads stored locally in `uploads/invoices` directory
- Supports PDF, JPG, PNG, DOC, DOCX formats up to 10MB

### Key NPM Packages
- `express` - Web server framework
- `drizzle-orm` + `pg` - Database operations
- `passport` + `openid-client` - Authentication
- `@tanstack/react-query` - Frontend data fetching
- `zod` - Runtime validation
- `multer` - File upload handling