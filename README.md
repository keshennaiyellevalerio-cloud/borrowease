# LENSORA — Camera Rental Platform

**LENSORA** (*Every frame deserves...*) is a full-stack web application built specifically for browsing, reserving, and managing camera rentals. Powered by React, Node.js/Express, and MySQL (`lensora_db`), it combines a customer booking portal, live availability calendars, customer-to-studio messaging, and an admin studio workspace.

---

## Key Features

### Customer Rental Experience
- **Camera Catalog & Filtering:** Browse **Mirrorless Cameras**, **DSLR Cameras**, **Film Cameras**, and **Action & Pocket Cams** with live search, category filters, and an available-only toggle.
- **Availability Calendar & Reservation Modal (`GearModal`):**
  - Monthly availability calendar blocking reserved dates and a 2-hour studio turnover buffer between camera rentals.
  - Fixed pickup/return time slots with automatic rental day calculation (including a 3-hour grace window).
  - Store pickup (`₱0`) or zone-based home delivery with automatic fee calculation.
  - Flexible payment options (Full Payment or Upfront Slot Security via GCash, Maya, Bank Transfer, or Cash) with refundable security deposit tracking.
  - **"Shot on This Camera"** sample photo gallery and verified renter ratings and reviews.
- **Wishlist & Renter Portal (`CustomerPortal`):** Save cameras to a personal wishlist, track active and completed camera rentals, and post reviews after returning a camera.
- **Studio Chat Widget (`StudioChatWidget`):** Floating customer-to-studio chat drawer with camera context attachment (`Ask Studio`), 6-second polling updates, and unread reply count badges.

### Admin Studio Dashboard (`AdminDashboard`)
- **Studio Overview:** Live metrics for rental revenue, active/pending/overdue bookings, camera availability, most-rented bodies, and low-stock alerts.
- **Camera Catalog & Inventory Management:** Add, edit, or deactivate camera listings with sensor specs, resolution, lens mount compatibility, included accessories, daily rates, security deposits, image uploads (`multer`), and up to 6 sample shots per camera.
- **Rentals, Returns & Security Deposits:** Approve or reject reservations, update pickup/delivery statuses, record return condition inspections, and process deposit refunds.
- **Studio Messages Inbox:** Threaded customer inbox with unread counters and direct studio replies.
- **Customer Directory & Activity Logs:** View registered renter accounts and audit logs of studio actions.

---

## Tech Stack

- **Frontend:** React, Vite, Tailwind CSS
- **Backend:** Node.js, Express, `mysql2/promise`, JWT Authentication, Multer
- **Database:** MySQL 8 (`lensora_db`)

---

## Project Structure

```text
lensora/
├── client/                     # React + Vite frontend
│   ├── src/
│   │   ├── components/
│   │   │   ├── admin/          # Admin overview, bookings, equipment, inventory, returns & logs tabs
│   │   │   ├── AdminDashboard.jsx
│   │   │   ├── AuthModal.jsx
│   │   │   ├── CatalogSection.jsx
│   │   │   ├── CustomerPortal.jsx
│   │   │   ├── GearModal.jsx
│   │   │   ├── NavBar.jsx
│   │   │   ├── StudioChatWidget.jsx
│   │   │   └── StudioFooter.jsx
│   │   ├── services/
│   │   │   └── api.js          # Fetch wrapper & auth token helpers
│   │   ├── App.jsx
│   │   └── main.jsx
│   └── package.json
└── server/                     # Node.js + Express REST API
    ├── routes/
    │   ├── admin.js            # Admin camera CRUD, bookings, returns, payments & chat inbox
    │   ├── auth.js             # Login, registration & JWT middleware
    │   ├── bookings.js         # Camera reservation creation & availability checks
    │   ├── customer.js         # Wishlist, reviews & customer studio chat
    │   └── equipment.js        # Public camera catalog & details
    ├── uploads/equipment/      # Uploaded camera & sample shot images
    ├── db.js                   # MySQL connection pool
    ├── index.js                # Express server entry point
    └── package.json
