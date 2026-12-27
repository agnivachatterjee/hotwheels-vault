# 🏎️ Hot Wheels Diecast Vault & Resale Portfolio

A luxury, dark-themed Hot Wheels collector portfolio tracker with real-time valuation, dynamic currency conversion, multi-series filtering, and interactive valuation analytics.

🔗 **Live Deployment**: [https://hotwheels-vault-gamma.vercel.app](https://hotwheels-vault-gamma.vercel.app)

---

## ✨ Features

- 🏎️ **Full 86-Vehicle Collection (74 Packages)**: Complete curated catalog of 85 Hot Wheels + 1 Majorette diecast vehicles—including Ferrari, Formula 1, JDM icons, American muscle, vintage classics, and 3 sealed 5-packs (Ferrari 5-Pack 2026, Formula 1 5-Pack 2025, HW Motor Show 5-Pack) with zero double-counting.
- 💰 **Live Resale Valuations**: Real-time minimum, maximum, and median market price tracking with exact INR Indian-market ranges alongside USD (`$246.00 – $514.00` / `₹23,876 – ₹42,420`) and portfolio aggregate KPIs.
- 🌍 **Multi-Currency Engine**: Native USD and INR valuations plus live conversions across EUR (€), GBP (£), CAD ($), and AUD ($).
- 📈 **Valuation Visualizer**: Interactive Chart.js projection analytics toggling between Top Gainers and Portfolio Value Trajectories.
- 🔍 **Dynamic Filtering & Search**: Instant real-time search and filtering by series (JDM, Exotics, Muscle, Formula 1, Classics).
- ➕ **Custom Car Addition**: Add your own models to the vault with full local storage (`localStorage`) persistence and deletion options.
- 🔐 **Cloud Authentication & User Separation**: Multi-device cloud sync with Supabase (Email & Password), user profiles, and Row Level Security (RLS) ensuring strict private vault isolation per collector.
- 🃏 **Collector Blister Card Visuals & Modal**: Detailed diecast inspection modal with casting lore, production series, and tier badges.

---

## 🔐 Supabase Cloud Setup (Optional for Multi-Device Sync)

The application works offline with local storage by default. To enable cloud user authentication and multi-device sync:

1. Create a free project at [supabase.com](https://supabase.com).
2. In your Supabase project dashboard, open the **SQL Editor** and run the contents of [`supabase-schema.sql`](./supabase-schema.sql). This provisions:
   - `profiles` table linked to `auth.users`
   - `user_cars` table with user foreign keys
   - Strict Row Level Security (RLS) policies guaranteeing data isolation
3. In your Hot Wheels Vault app, click **Sign In &rarr; Cloud Settings** tab, paste your **Project URL** and **Anon Key**, and click **Save & Connect Cloud** (or set them directly in [`supabase-config.js`](./supabase-config.js)).
4. You can now register collector accounts and log in from any device!

---

## 🛠️ Tech Stack

- **Frontend**: Vanilla HTML5, Modern CSS3 (Glassmorphism, custom gradients, carbon fiber textures, responsive grid)
- **Logic**: Vanilla JavaScript (ES6+)
- **Cloud Backend & Auth**: Supabase (PostgreSQL + GoTrue Auth with Row Level Security)
- **Charts**: Chart.js
- **Deployment**: Vercel

---

## 🚀 Running Locally

Clone the repository and serve static files:

```bash
# Clone repository
git clone https://github.com/agnivachatterjee/hotwheels-vault.git

# Navigate to project directory
cd hotwheels-vault

# Start a local static server
npx serve .
# OR with Python
python -m http.server 8080
```

Open `http://localhost:8080` in your browser.

