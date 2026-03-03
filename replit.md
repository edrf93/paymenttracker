# Monetix Payment Tracker

## Overview

Monetix Payment Tracker is an internal web application for managing client payments for ad networks. It allows users to track monthly revenue from 100+ clients, manage payment thresholds, handle invoice uploads, and monitor payment statuses. The application uses custom email/password authentication for internal users and PostgreSQL for data persistence.

## Recent Changes (January 2026)

- Updated branding to Monetix with custom logo
- Replaced Replit Auth with internal email/password authentication
- Users are created manually in database using `npx tsx scripts/create-user.ts <email> <password> [firstName] [lastName]`
- Simplified landing page with login form for internal use only
- Dashboard shows total payments by default, with month/year selector to filter to specific month view
- Payment terms count from month-end, not from invoice creation date (e.g., January revenue with 60-day term is due 60 days after Jan 31)
- Platform dating: January 2025 to December 2036
- Client page filters: by month, paid/unpaid status, invoice received status
- Password change functionality in Settings UI
- Client information is fully editable via Edit Client dialog
- Fixed payment status logic: "Ready to Pay" requires BOTH payment term elapsed AND threshold met by eligible revenues only
- Added overdue payment warning system with consistent detection across all pages
- Added user management system with admin role (isAdmin field)
- Admin users can create, edit, delete users and reset passwords via User Management tab in Settings
- Regular users can only change their own password; admin-only endpoints protected by isAdmin middleware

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

### Payment Status Logic
- **Payment Status Labels** (per month):
  - **Paid**: All revenues for that month are paid
  - **Ready to Pay**: Invoice received + payment term elapsed + month's unpaid amount >= threshold
  - **Threshold Met**: Month's unpaid amount >= threshold (but invoice or term not yet met)
  - **Accumulating**: Month's unpaid amount is below the threshold
  - **No Balance**: No unpaid balance
- **View Behavior**:
  - **Monthly view**: Status uses cumulative unpaid balance (from selected month and earlier only, not future months) vs threshold to determine if threshold is met; invoice and term checks are month-specific
  - **Total view**: If ANY month across all revenues is "Ready to Pay", client shows "Ready to Pay". Otherwise uses cumulative unpaid balance vs threshold.
- **Overdue Definition**: A payment is considered overdue when ALL of the following are true:
  1. Payment term has elapsed (calculated from month-end + payment term days)
  2. Cumulative unpaid balance meets or exceeds minimum threshold
  3. The revenue is still unpaid
  - Invoice receipt status does NOT affect overdue determination
- **UI Indicators**: Red dot next to client name, red highlighted dates in revenue history, "Overdue Only" filter option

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
- **Custom Auth**: Email/password authentication with bcrypt password hashing
- **Session Management**: Sessions stored in PostgreSQL `sessions` table via connect-pg-simple
- **User Creation**: Users are created manually using `npx tsx scripts/create-user.ts <email> <password> [firstName] [lastName]`
- **Password Change**: Users can change their password from the Settings page

### File Storage
- **Replit Object Storage**: All file uploads (invoices and client agreements) are stored in Replit's persistent Object Storage (GCS-backed)
- Files persist across restarts and deployments
- Upload flow uses presigned URLs for direct-to-storage uploads
- Supports PDF, JPG, PNG, DOC, DOCX formats up to 10MB
- File paths stored in database as `/objects/uploads/<UUID>` format

### Key NPM Packages
- `express` - Web server framework
- `drizzle-orm` + `pg` - Database operations
- `passport` + `openid-client` - Authentication
- `@tanstack/react-query` - Frontend data fetching
- `zod` - Runtime validation
- `multer` - File upload handling