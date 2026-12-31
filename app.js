// ==========================================================================
// HOT WHEELS DIECAST VAULT - CONTROLLER & ANALYTICS ENGINE
// ==========================================================================

// Currency Exchange Rates (Base USD)
const CURRENCIES = {
  USD: { symbol: "$", rate: 1.0, precision: 2 },
  EUR: { symbol: "€", rate: 0.92, precision: 2 },
  GBP: { symbol: "£", rate: 0.79, precision: 2 },
  INR: { symbol: "₹", rate: 83.50, precision: 0 },
  CAD: { symbol: "CA$", rate: 1.36, precision: 2 },
  AUD: { symbol: "A$", rate: 1.52, precision: 2 }
};

let currentCurrency = "USD";
let activeCategory = "all";
let searchQuery = "";
let currentSort = "maxResale-desc";
let currentChartView = "portfolio";
let appreciationChartInstance = null;
let lastDisplayedCars = [];

// ==============================================================================
// LOCAL VAULT AUTHENTICATION & USER SEPARATION ENGINE
// ==============================================================================
const LocalAuthManager = {
  getUsers() {
    try {
      const u = localStorage.getItem("hotwheels_vault_users");
      return u ? JSON.parse(u) : [];
    } catch (e) {
      return [];
    }
  },
  saveUsers(users) {
    localStorage.setItem("hotwheels_vault_users", JSON.stringify(users));
  },
  getSession() {
    try {
      const s = localStorage.getItem("hotwheels_vault_active_user");
      return s ? JSON.parse(s) : null;
    } catch (e) {
      return null;
    }
  },
  setSession(user) {
    if (user) {
      localStorage.setItem("hotwheels_vault_active_user", JSON.stringify(user));
    } else {
      localStorage.removeItem("hotwheels_vault_active_user");
    }
  },
  signUp(email, password, displayName) {
    const users = this.getUsers();
    const cleanEmail = email.trim().toLowerCase();
    const existing = users.find(u => u.email.toLowerCase() === cleanEmail);
    if (existing) {
      throw new Error("An account with this email address already exists. Please sign in.");
    }
    const name = displayName.trim() || cleanEmail.split("@")[0];
    const newUser = {
      id: "usr_" + Date.now(),
      email: cleanEmail,
      displayName: name,
      password: btoa(password), // Obfuscate password in local storage
      createdAt: new Date().toISOString(),
      tier: "Verified Collector"
    };
    users.push(newUser);
    this.saveUsers(users);
    this.setSession(newUser);
    return newUser;
  },
  signIn(email, password) {
    const users = this.getUsers();
    const cleanEmail = email.trim().toLowerCase();
    const user = users.find(u => u.email.toLowerCase() === cleanEmail);
    if (!user) {
      throw new Error("No vault account found for this email. Click 'Create Account' to register!");
    }
    if (user.password !== btoa(password)) {
      throw new Error("Incorrect password. Please verify your credentials.");
    }
    this.setSession(user);
    return user;
  },
  signOut() {
    this.setSession(null);
  }
};

// Authentication & Custom Cars State
let currentUser = null;
let customCars = [];

function loadLocalCustomCars() {
  try {
    const saved = localStorage.getItem("hot_wheels_custom_cars");
    if (saved) return JSON.parse(saved);
  } catch (e) {
    console.warn("Could not load custom cars from localStorage", e);
  }
  return [];
}

function getAllCars() {
  return [...HOT_WHEELS_COLLECTION, ...customCars];
}

function saveCustomCars() {
  try {
    if (currentUser && !currentUser.isCloud) {
      // Store under this specific user's private storage key for complete user separation
      const userCarsKey = `hotwheels_vault_cars_${currentUser.id}`;
      localStorage.setItem(userCarsKey, JSON.stringify(customCars));
    } else if (!currentUser) {
      // Guest shared storage
      localStorage.setItem("hot_wheels_custom_cars", JSON.stringify(customCars));
    }
  } catch (e) {
    console.error("Failed to save custom cars", e);
  }
}

// Sync user-isolated cars from Supabase or scoped local storage
async function syncUserCollection() {
  const client = window.supabaseVault ? window.supabaseVault.getClient() : null;

  if (currentUser && currentUser.isCloud && client) {
    // 1. Cloud Supabase Authenticated User
    try {
      const { data, error } = await client
        .from("user_cars")
        .select("*")
        .order("created_at", { ascending: false });

      if (!error && data) {
        customCars = data.map(row => ({
          id: row.id,
          name: row.name,
          year: row.year,
          brand: row.brand,
          series: row.series,
          category: row.category,
          color: row.color,
          cardType: row.card_type,
          condition: row.condition,
          purchasePrice: parseFloat(row.purchase_price) || 1.50,
          minResale: parseFloat(row.min_resale) || 5.00,
          maxResale: parseFloat(row.max_resale) || 12.00,
          proj3Yr: parseFloat(row.proj_3yr) || 18.00,
          proj5Yr: parseFloat(row.proj_5yr) || 26.00,
          rarity: row.rarity || "Custom Vault Addition",
          carIcon: row.car_icon || "supra",
          description: row.description || "",
          isCustom: true,
          isCloud: true
        }));
      } else {
        customCars = loadLocalCustomCars();
      }
    } catch (err) {
      console.error("Failed syncing cloud vault:", err);
      customCars = loadLocalCustomCars();
    }
  } else if (currentUser && !currentUser.isCloud) {
    // 2. Local Authenticated User: Load from user-isolated key
    const userCarsKey = `hotwheels_vault_cars_${currentUser.id}`;
    try {
      const saved = localStorage.getItem(userCarsKey);
      customCars = saved ? JSON.parse(saved) : [];
    } catch (e) {
      customCars = [];
    }
  } else {
    // 3. Guest Mode / Default
    customCars = loadLocalCustomCars();
  }

  processCollection();
}

function updateCategoryPillCounts() {
  const all = getAllCars();
  const counts = {
    all: all.length,
    jdm: all.filter(c => c.category === "jdm").length,
    exotic: all.filter(c => c.category === "exotic").length,
    muscle: all.filter(c => c.category === "muscle").length,
    classic: all.filter(c => c.category === "classic").length,
    track: all.filter(c => c.category === "track").length,
    original: all.filter(c => c.category === "original").length
  };

  for (const [key, count] of Object.entries(counts)) {
    const el = document.getElementById(`count-${key}`);
    if (el) el.textContent = count;
  }
}

// Toast Notification
function showToast(message, icon = "fa-fire-flame-curved") {
  const container = document.getElementById("toastContainer");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = "vault-toast";
  toast.innerHTML = `
    <i class="fa-solid ${icon} toast-icon"></i>
    <span>${message}</span>
  `;

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.transition = "all 0.3s ease";
    toast.style.opacity = "0";
    toast.style.transform = "translateY(15px)";
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// Exact currency-aware value lookup (uses native INR market values when available)
function getCarValue(car, field) {
  if (currentCurrency === "INR") {
    const inrKey = `${field}INR`;
    if (typeof car[inrKey] === "number") {
      return car[inrKey];
    }
  }
  const conf = CURRENCIES[currentCurrency] || CURRENCIES.USD;
  return (car[field] || 0) * conf.rate;
}

function getCarAvgValue(car) {
  return (getCarValue(car, "minResale") + getCarValue(car, "maxResale")) / 2;
}

function getPackRangeValues(car) {
  if (!car.packValuation) return null;
  if (currentCurrency === "INR" && typeof car.packValuation.minINR === "number") {
    return { min: car.packValuation.minINR, max: car.packValuation.maxINR };
  }
  const conf = CURRENCIES[currentCurrency] || CURRENCIES.USD;
  return {
    min: car.packValuation.minUSD * conf.rate,
    max: car.packValuation.maxUSD * conf.rate
  };
}

function formatMoney(val) {
  const conf = CURRENCIES[currentCurrency] || CURRENCIES.USD;
  if (conf.precision === 0) {
    return `${conf.symbol}${Math.round(val).toLocaleString()}`;
  }
  return `${conf.symbol}${val.toFixed(2)}`;
}

// Smart Color Resolver for 86-vehicle catalog (prefers primary color before '/' or '(')
function resolveCarColors(colorStr = "") {
  const matchColor = (c) => {
    if (c.includes("dark red") || c.includes("maroon")) return { primary: "#991b1b", secondary: "#450a0a", accent: "#f87171" };
    if (c.includes("lime")) return { primary: "#84cc16", secondary: "#365314", accent: "#facc15" };
    if (c.includes("mint")) return { primary: "#34d399", secondary: "#065f46", accent: "#ecfdf5" };
    if (c.includes("burnt orange")) return { primary: "#c2410c", secondary: "#7c2d12", accent: "#fb923c" };
    if (c.includes("copper") || c.includes("bronze")) return { primary: "#b45309", secondary: "#451a03", accent: "#f59e0b" };
    if (c.includes("brown")) return { primary: "#78350f", secondary: "#292524", accent: "#d97706" };
    if (c.includes("dark teal") || c.includes("dark green")) return { primary: "#065f46", secondary: "#022c22", accent: "#2dd4bf" };
    if (c.includes("teal") || c.includes("cyan") || c.includes("turquoise")) return { primary: "#0891b2", secondary: "#083344", accent: "#22d3ee" };
    if (c.includes("dark blue") || c.includes("navy")) return { primary: "#1e3a8a", secondary: "#0f172a", accent: "#facc15" };
    if (c.includes("light blue")) return { primary: "#38bdf8", secondary: "#0369a1", accent: "#f8fafc" };
    if (c.includes("metallic green")) return { primary: "#059669", secondary: "#022c22", accent: "#6ee7b7" };
    if (c.includes("green")) return { primary: "#16a34a", secondary: "#052e16", accent: "#4ade80" };
    if (c.includes("metallic gold") || c.includes("gold")) return { primary: "#ca8a04", secondary: "#422006", accent: "#fde047" };
    if (c.includes("pink")) return { primary: "#ec4899", secondary: "#831843", accent: "#f9a8d4" };
    if (c.includes("purple")) return { primary: "#7e22ce", secondary: "#3b0764", accent: "#d8b4fe" };
    if (c.includes("tan") || c.includes("beige")) return { primary: "#d6b48a", secondary: "#785a3d", accent: "#fef3c7" };
    if (c.includes("cream")) return { primary: "#fef3c7", secondary: "#78350f", accent: "#f59e0b" };
    if (c.includes("orange")) return { primary: "#ea580c", secondary: "#7c2d12", accent: "#fdba74" };
    if (c.includes("yellow")) return { primary: "#eab308", secondary: "#713f12", accent: "#1e293b" };
    if (c.includes("red")) return { primary: "#dc2626", secondary: "#450a0a", accent: "#f8fafc" };
    if (c.includes("blue")) return { primary: "#2563eb", secondary: "#0f172a", accent: "#60a5fa" };
    if (c.includes("silver")) return { primary: "#94a3b8", secondary: "#334155", accent: "#f1f5f9" };
    if (c.includes("dark grey") || c.includes("grey") || c.includes("gray")) return { primary: "#475569", secondary: "#0f172a", accent: "#cbd5e1" };
    if (c.includes("white")) return { primary: "#f1f5f9", secondary: "#334155", accent: "#ef4444" };
    if (c.includes("black")) return { primary: "#1e293b", secondary: "#020617", accent: colorStr.toLowerCase().includes("lime") ? "#84cc16" : (colorStr.toLowerCase().includes("gold") ? "#fbbf24" : "#94a3b8") };
    return null;
  };
  const primaryPart = colorStr.split(/[\/(]/)[0].trim().toLowerCase();
  return matchColor(primaryPart) || matchColor(colorStr.toLowerCase()) || { primary: "#ff2800", secondary: "#0f172a", accent: "#ffb703" };
}

function getCardStamp(car) {
  if (car.diecastBrand && car.diecastBrand !== "Hot Wheels") {
    return { label: car.diecastBrand.toUpperCase(), icon: "fa-star", cls: "stamp-alt-brand" };
  }
  if (car.packLead) {
    return { label: `5-PACK ${car.packSlot}`, icon: "fa-boxes-stacked", cls: "stamp-pack" };
  }
  if (car.isPackMember) {
    return { label: `IN 5-PACK`, icon: "fa-box", cls: "stamp-pack-member" };
  }
  if ((car.cardType || "").includes("Premium")) {
    return { label: "PREMIUM", icon: "fa-crown", cls: "stamp-premium" };
  }
  if ((car.cardType || "").includes("Silver Series")) {
    return { label: "SILVER", icon: "fa-award", cls: "stamp-silver" };
  }
  if ((car.cardType || "").includes("Gold Edition")) {
    return { label: "GOLD ED.", icon: "fa-gem", cls: "stamp-premium" };
  }
  if ((car.cardType || "").includes("56th Anniv")) {
    return { label: "56TH ANNIV.", icon: "fa-trophy", cls: "stamp-silver" };
  }
  return { label: "HW MINT", icon: "fa-certificate", cls: "" };
}

// SVG Silhouette Generator for realistic diecast representations
function getCarSvg(car, isModal = false) {
  const { primary: primaryColor, accent: paletteAccent } = resolveCarColors(car.color);
  const accentColor = car.category === "track" ? "#00f0ff" : paletteAccent;
  const uid = `${isModal ? "m-" : ""}${car.id}`;
  const body = car.bodyType || (car.category === "track" ? "f1" : (car.category === "classic" || car.category === "muscle" ? "muscle" : "gt"));

  if (body === "f1") {
    // Open-wheel Formula 1 profile
    return `
      <svg class="${isModal ? 'modal-car-svg' : 'car-vector-svg'}" viewBox="0 0 320 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="f1Grad-${uid}" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#090d16" />
            <stop offset="60%" stop-color="${primaryColor}" />
            <stop offset="100%" stop-color="${accentColor}" />
          </linearGradient>
          <radialGradient id="tireGrad-${uid}" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#475569" />
            <stop offset="70%" stop-color="#0f172a" />
            <stop offset="100%" stop-color="#020617" />
          </radialGradient>
        </defs>
        <ellipse cx="160" cy="88" rx="145" ry="8" fill="rgba(0,0,0,0.5)" filter="blur(4px)" />
        <path d="M10 70 L55 68 L100 52 L170 50 L200 40 L240 40 L280 48 L310 48 L315 54 L305 60 L240 60 L180 62 L90 74 Z" fill="url(#f1Grad-${uid})" />
        <rect x="12" y="32" width="28" height="8" rx="2" fill="#0f172a" />
        <rect x="24" y="40" width="8" height="28" fill="#1e293b" />
        <rect x="8" y="24" width="38" height="6" rx="2" fill="${accentColor}" />
        <path d="M175 48 C185 36 210 36 220 48 Z" fill="#020617" />
        <path d="M182 46 Q200 38 215 46" stroke="#00f0ff" stroke-width="3" stroke-linecap="round" fill="none" />
        <circle cx="195" cy="43" r="6" fill="#f59e0b" />
        <path d="M140 55 L210 52 L225 65 L135 68 Z" fill="#1e293b" opacity="0.8" />
        <path d="M80 68 L220 54" stroke="${accentColor}" stroke-width="3" stroke-linecap="round" />
        <path d="M110 65 L170 56" stroke="#ffffff" stroke-width="1.5" stroke-dasharray="4 3" />
        <circle cx="265" cy="68" r="22" fill="url(#tireGrad-${uid})" stroke="#334155" stroke-width="2" />
        <circle cx="265" cy="68" r="10" fill="#020617" stroke="${accentColor}" stroke-width="2" />
        <circle cx="65" cy="68" r="24" fill="url(#tireGrad-${uid})" stroke="#334155" stroke-width="2" />
        <circle cx="65" cy="68" r="11" fill="#020617" stroke="${accentColor}" stroke-width="2" />
        <circle cx="65" cy="68" r="3" fill="#ff2800" />
        <circle cx="265" cy="68" r="3" fill="#ff2800" />
      </svg>
    `;
  } else if (body === "truck") {
    // Pickup Truck Profile
    return `
      <svg class="${isModal ? 'modal-car-svg' : 'car-vector-svg'}" viewBox="0 0 320 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="trkGrad-${uid}" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#0f172a" />
            <stop offset="40%" stop-color="${primaryColor}" />
            <stop offset="100%" stop-color="${primaryColor}" />
          </linearGradient>
          <radialGradient id="trkWheel-${uid}" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#e2e8f0" />
            <stop offset="45%" stop-color="#64748b" />
            <stop offset="75%" stop-color="#1e293b" />
            <stop offset="100%" stop-color="#020617" />
          </radialGradient>
        </defs>
        <ellipse cx="160" cy="86" rx="140" ry="7" fill="rgba(0,0,0,0.5)" filter="blur(3px)" />
        <path d="M20 68 L22 44 L125 44 L145 24 L218 24 L245 43 L302 45 L306 54 L304 68 L280 68 C275 55 240 55 235 68 L112 68 C107 55 72 55 67 68 Z" fill="url(#trkGrad-${uid})" />
        <path d="M150 28 L212 28 L235 43 L145 43 Z" fill="#0f172a" opacity="0.88" />
        <path d="M154 30 L185 30 L185 41 L149 41 Z" fill="#38bdf8" opacity="0.4" />
        <path d="M191 30 L209 30 L229 41 L191 41 Z" fill="#38bdf8" opacity="0.4" />
        <line x1="25" y1="62" x2="300" y2="62" stroke="${accentColor}" stroke-width="1.5" opacity="0.7" />
        <circle cx="90" cy="68" r="20" fill="url(#trkWheel-${uid})" stroke="#475569" stroke-width="2" />
        <circle cx="90" cy="68" r="8" fill="#f8fafc" />
        <circle cx="258" cy="68" r="20" fill="url(#trkWheel-${uid})" stroke="#475569" stroke-width="2" />
        <circle cx="258" cy="68" r="8" fill="#f8fafc" />
      </svg>
    `;
  } else if (body === "wagon") {
    // Wagon / Van Profile
    return `
      <svg class="${isModal ? 'modal-car-svg' : 'car-vector-svg'}" viewBox="0 0 320 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="wgnGrad-${uid}" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#0f172a" />
            <stop offset="30%" stop-color="${primaryColor}" />
            <stop offset="100%" stop-color="${primaryColor}" />
          </linearGradient>
          <radialGradient id="wgnWheel-${uid}" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#ffffff" />
            <stop offset="45%" stop-color="#94a3b8" />
            <stop offset="70%" stop-color="#334155" />
            <stop offset="100%" stop-color="#0f172a" />
          </radialGradient>
        </defs>
        <ellipse cx="160" cy="86" rx="140" ry="7" fill="rgba(0,0,0,0.5)" filter="blur(3px)" />
        <path d="M24 68 L28 38 L52 24 L212 24 L252 44 L300 48 L306 58 L302 68 L278 68 C273 56 238 56 233 68 L112 68 C107 56 72 56 67 68 Z" fill="url(#wgnGrad-${uid})" />
        <path d="M56 28 L206 28 L236 44 L42 44 Z" fill="#0f172a" opacity="0.86" />
        <path d="M60 30 L108 30 L108 42 L48 42 Z" fill="#38bdf8" opacity="0.38" />
        <path d="M114 30 L164 30 L164 42 L114 42 Z" fill="#38bdf8" opacity="0.4" />
        <path d="M170 30 L203 30 L230 42 L170 42 Z" fill="#38bdf8" opacity="0.4" />
        <line x1="28" y1="62" x2="300" y2="62" stroke="${accentColor}" stroke-width="2" opacity="0.7" />
        <circle cx="90" cy="68" r="18" fill="url(#wgnWheel-${uid})" stroke="#64748b" stroke-width="2" />
        <circle cx="90" cy="68" r="7" fill="#f8fafc" />
        <circle cx="256" cy="68" r="18" fill="url(#wgnWheel-${uid})" stroke="#64748b" stroke-width="2" />
        <circle cx="256" cy="68" r="7" fill="#f8fafc" />
      </svg>
    `;
  } else if (body === "muscle") {
    // American Muscle / Classic Long-Hood Coupe Profile
    return `
      <svg class="${isModal ? 'modal-car-svg' : 'car-vector-svg'}" viewBox="0 0 320 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="muscleGrad-${uid}" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#0f172a" />
            <stop offset="35%" stop-color="${primaryColor}" />
            <stop offset="100%" stop-color="${primaryColor}" />
          </linearGradient>
          <radialGradient id="chromeWheel-${uid}" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#ffffff" />
            <stop offset="45%" stop-color="#94a3b8" />
            <stop offset="70%" stop-color="#334155" />
            <stop offset="100%" stop-color="#0f172a" />
          </radialGradient>
        </defs>
        <ellipse cx="160" cy="86" rx="140" ry="7" fill="rgba(0,0,0,0.5)" filter="blur(3px)" />
        <path d="M18 68 L28 48 L75 42 L115 30 L200 30 L250 44 L302 46 L308 55 L305 68 L285 70 C280 58 245 58 240 70 L135 70 C130 58 95 58 90 70 Z" fill="url(#muscleGrad-${uid})" />
        <path d="M120 33 L195 33 L235 44 L110 44 Z" fill="#0f172a" opacity="0.85" />
        <path d="M125 35 L165 35 L165 43 L115 43 Z" fill="#38bdf8" opacity="0.45" />
        <path d="M172 35 L193 35 L228 43 L172 43 Z" fill="#38bdf8" opacity="0.4" />
        <path d="M225 42 L260 40 L260 44 Z" fill="#0f172a" />
        <line x1="22" y1="65" x2="305" y2="65" stroke="${accentColor}" stroke-width="1.5" opacity="0.7" />
        <circle cx="112" cy="68" r="18" fill="url(#chromeWheel-${uid})" stroke="#64748b" stroke-width="2" />
        <circle cx="112" cy="68" r="8" fill="#f8fafc" />
        <circle cx="262" cy="68" r="18" fill="url(#chromeWheel-${uid})" stroke="#64748b" stroke-width="2" />
        <circle cx="262" cy="68" r="8" fill="#f8fafc" />
      </svg>
    `;
  } else {
    // Modern GT / Supercar / JDM Sleek Aerodynamic Profile
    return `
      <svg class="${isModal ? 'modal-car-svg' : 'car-vector-svg'}" viewBox="0 0 320 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="gtGrad-${uid}" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#020617" />
            <stop offset="30%" stop-color="${primaryColor}" />
            <stop offset="85%" stop-color="${primaryColor}" />
            <stop offset="100%" stop-color="#1e293b" />
          </linearGradient>
          <radialGradient id="tunerRim-${uid}" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="${accentColor}" />
            <stop offset="60%" stop-color="#0f172a" />
            <stop offset="100%" stop-color="#020617" />
          </radialGradient>
        </defs>
        <ellipse cx="160" cy="85" rx="142" ry="7" fill="rgba(0,0,0,0.55)" filter="blur(3px)" />
        <path d="M16 38 L42 38 L35 48 L22 48 Z" fill="#0f172a" />
        <rect x="25" y="44" width="4" height="14" fill="#334155" />
        <path d="M22 66 L30 52 L68 46 L108 34 L175 32 L225 43 L285 50 L308 58 L305 68 L275 68 C270 56 238 56 233 68 L125 68 C120 56 88 56 83 68 Z" fill="url(#gtGrad-${uid})" />
        <path d="M112 36 L172 35 L218 44 L102 44 Z" fill="#020617" opacity="0.9" />
        <path d="M118 37 L155 37 L155 43 L108 43 Z" fill="#00f0ff" opacity="0.4" />
        <path d="M160 37 L170 37 L210 43 L160 43 Z" fill="#00f0ff" opacity="0.3" />
        <path d="M298 56 L306 58 L296 61 Z" fill="#ffffff" opacity="0.9" />
        <line x1="85" y1="64" x2="230" y2="64" stroke="#000" stroke-width="2.5" opacity="0.5" />
        <circle cx="104" cy="68" r="17" fill="url(#tunerRim-${uid})" stroke="#475569" stroke-width="2" />
        <circle cx="104" cy="68" r="6" fill="#f8fafc" />
        <circle cx="254" cy="68" r="17" fill="url(#tunerRim-${uid})" stroke="#475569" stroke-width="2" />
        <circle cx="254" cy="68" r="6" fill="#f8fafc" />
      </svg>
    `;
  }
}

// Currency Formatter
function formatPrice(valInUSD) {
  const conf = CURRENCIES[currentCurrency] || CURRENCIES.USD;
  const converted = valInUSD * conf.rate;
  if (conf.precision === 0) {
    return `${conf.symbol}${Math.round(converted).toLocaleString()}`;
  }
  return `${conf.symbol}${converted.toFixed(2)}`;
}

// Calculate ROI Percentage
function getRoiPercent(purchase, current) {
  if (!purchase || purchase === 0) return 0;
  return Math.round(((current - purchase) / purchase) * 100);
}

// Category Badge Class Mapping
function getCategoryTagClass(cat) {
  const map = {
    jdm: "tag-jdm",
    muscle: "tag-muscle",
    exotic: "tag-exotic",
    classic: "tag-classic",
    track: "tag-track",
    original: "tag-original"
  };
  return map[cat] || "tag-jdm";
}

function getCategoryLabel(cat) {
  const map = {
    jdm: "J-Imports / Tuner",
    muscle: "Muscle Mania",
    exotic: "Supercars & Exotics",
    classic: "Vintage Classics",
    track: "Formula 1 / Track",
    original: "Hot Wheels Originals"
  };
  return map[cat] || cat;
}

// Live Calculations & KPI Updates
function updateLiveMetrics(displayedCars) {
  const count = displayedCars.length;
  const packageCount = displayedCars.filter(c => !c.isPackMember).length;
  const packIds = new Set(displayedCars.filter(c => c.packId).map(c => c.packId));
  const leadIds = new Set(displayedCars.filter(c => c.packLead).map(c => c.packId));
  const orphanBundled = displayedCars.filter(c => c.isPackMember && !leadIds.has(c.packId)).length;

  const totalPurchase = displayedCars.reduce((acc, car) => acc + getCarValue(car, "purchasePrice"), 0);
  const totalMin = displayedCars.reduce((acc, car) => acc + getCarValue(car, "minResale"), 0);
  const totalMax = displayedCars.reduce((acc, car) => acc + getCarValue(car, "maxResale"), 0);
  const totalAvg = displayedCars.reduce((acc, car) => acc + getCarAvgValue(car), 0);
  const total3Yr = displayedCars.reduce((acc, car) => acc + getCarValue(car, "proj3Yr"), 0);
  const total5Yr = displayedCars.reduce((acc, car) => acc + getCarValue(car, "proj5Yr"), 0);

  const minRoi = getRoiPercent(totalPurchase, totalMin);
  const maxRoi = getRoiPercent(totalPurchase, totalMax);
  const avgRoi = getRoiPercent(totalPurchase, totalAvg);
  const netGain = totalAvg - totalPurchase;

  // DOM Updates
  document.getElementById("kpiCount").innerHTML = `${count} <span class="kpi-subtext">Vehicles</span>`;
  const kpiCountSub = document.getElementById("kpiCountSub");
  if (kpiCountSub) {
    let note = `${packageCount} Packages`;
    if (packIds.size > 0 && orphanBundled === 0) {
      note += ` (${packIds.size} Five-Pack${packIds.size === 1 ? "" : "s"})`;
    } else if (orphanBundled > 0) {
      note += ` (${orphanBundled} bundled in 5-pack)`;
    }
    kpiCountSub.innerHTML = `<i class="fa-solid fa-boxes-stacked"></i> ${note}`;
  }

  document.getElementById("kpiPurchaseCost").textContent = formatMoney(totalPurchase);
  document.getElementById("kpiMinResale").textContent = formatMoney(totalMin);
  document.getElementById("kpiMaxResale").textContent = formatMoney(totalMax);
  document.getElementById("kpiAvgResale").textContent = formatMoney(totalAvg);

  document.getElementById("kpiMinRoi").textContent = `+${minRoi}% Floor Gain`;
  document.getElementById("kpiMaxRoi").textContent = `+${maxRoi}% Peak Gain`;
  document.getElementById("kpiAvgRoi").innerHTML = `
    <i class="fa-solid fa-arrow-trend-up"></i> Net Gain: +${formatMoney(netGain)} (+${avgRoi}%)
  `;

  // Milestone updates
  document.getElementById("milestoneCost").textContent = formatMoney(totalPurchase);
  document.getElementById("milestoneCurrent").textContent = formatMoney(totalAvg);
  document.getElementById("milestone3Yr").textContent = formatMoney(total3Yr);
  document.getElementById("milestone5Yr").textContent = formatMoney(total5Yr);

  document.getElementById("displayedCount").textContent = count;
  const totalCountEl = document.getElementById("totalCount");
  if (totalCountEl) totalCountEl.textContent = getAllCars().length;
  const footerCountEl = document.getElementById("footerStatsCount");
  if (footerCountEl) {
    const all = getAllCars();
    const allPkgs = all.filter(c => !c.isPackMember).length;
    footerCountEl.innerHTML = `<i class="fa-solid fa-box-archive"></i> ${all.length} Vehicles (${allPkgs} Packages)`;
  }
}

// Render Hot Wheels Blister Cards
function renderCarCards(cars) {
  const container = document.getElementById("carsGridContainer");
  const noResults = document.getElementById("noResultsMsg");

  if (cars.length === 0) {
    container.innerHTML = "";
    noResults.style.display = "block";
    return;
  }

  noResults.style.display = "none";
  let html = "";

  cars.forEach(car => {
    const isMember = Boolean(car.isPackMember);
    const minVal = getCarValue(car, "minResale");
    const maxVal = getCarValue(car, "maxResale");
    const costVal = getCarValue(car, "purchasePrice");
    const avgVal = (minVal + maxVal) / 2;
    const roi = isMember ? 0 : getRoiPercent(costVal, avgVal);
    const tagClass = getCategoryTagClass(car.category);
    const svgCode = getCarSvg(car);
    const stamp = getCardStamp(car);
    const packRange = getPackRangeValues(car);
    const makerLabel = car.diecastBrand && car.diecastBrand !== "Hot Wheels" ? `${car.diecastBrand} • ` : "";

    let pricingHtml = "";
    if (isMember && packRange) {
      pricingHtml = `
        <div class="card-pricing-panel card-pricing-bundled">
          <div class="price-range-header">
            <span>Pack Valuation</span>
            <span>Slot ${car.packSlot || ""}</span>
          </div>
          <div class="resale-numbers-row">
            <div class="resale-range-val resale-bundled-val">
              Included in 5-Pack
            </div>
            <div class="roi-badge badge-pack" title="Value tracked on pack lead entry to avoid double counting">
              <i class="fa-solid fa-box"></i> BUNDLED
            </div>
          </div>
          <div class="bundled-subnote">Full pack: <strong>${formatMoney(packRange.min)} – ${formatMoney(packRange.max)}</strong></div>
        </div>
      `;
    } else {
      pricingHtml = `
        <div class="card-pricing-panel">
          <div class="price-range-header">
            <span>${car.packLead ? "Full 5-Pack Resale" : "Estimated Resale"}</span>
            <span>Est. Retail: ${formatMoney(costVal)}</span>
          </div>

          <div class="resale-numbers-row">
            <div class="resale-range-val">
              ${formatMoney(minVal)} – ${formatMoney(maxVal)}
            </div>
            <div class="roi-badge" title="Appreciation ROI vs estimated retail baseline">
              <i class="fa-solid fa-arrow-trend-up"></i> +${roi}%
            </div>
          </div>

          <div class="projection-progress-bar" title="Projected growth trajectory">
            <div class="projection-fill" style="width: ${Math.min(100, Math.max(20, roi / 4))}%"></div>
          </div>
        </div>
      `;
    }

    const footerLeftHtml = isMember
      ? `<div class="proj-stat"><i class="fa-solid fa-boxes-stacked text-cyan"></i><span>${car.packName}</span></div>`
      : `<div class="proj-stat" title="5-Year Horizon Projection (2031)"><i class="fa-solid fa-wand-magic-sparkles text-gold"></i><span>5-Yr: <strong>${formatMoney(getCarValue(car, "proj5Yr"))}</strong></span></div>`;

    html += `
      <article class="diecast-card" data-id="${car.id}" data-category="${car.category}" onclick="openCarModal('${car.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openCarModal('${car.id}');}" tabindex="0" role="button" aria-label="Inspect ${car.name}">
        <!-- Top Blister Hang Card Art -->
        <div class="card-header-art">
          ${car.isCustom ? `
            <button class="btn-card-remove" title="Remove custom casting from vault" onclick="removeCustomCar(event, '${car.id}')">
              <i class="fa-solid fa-trash-can"></i>
            </button>
          ` : ''}
          <div class="card-hang-slot"></div>
          <div class="card-series-bar">
            <span class="series-badge" title="${car.series}">${car.series}</span>
            <span class="category-tag-badge ${tagClass}">${car.category.toUpperCase()}</span>
          </div>
        </div>

        <!-- Thermoformed Blister Chamber -->
        <div class="blister-chamber">
          <div class="hologram-stamp ${stamp.cls}">
            <i class="fa-solid ${stamp.icon}"></i> ${stamp.label}
          </div>
          <div class="car-silhouette-stage">
            ${svgCode}
          </div>
        </div>

        <!-- Diecast Specifications & Resale Info -->
        <div class="card-details">
          <div class="card-title-row">
            <div>
              <h3 class="car-model-name">${car.name}</h3>
              <div class="car-brand-sub">
                <i class="fa-solid fa-industry"></i> ${makerLabel}${car.brand} &bull; ${car.color}
              </div>
            </div>
            <span class="casting-year-tag">${car.year}</span>
          </div>

          ${pricingHtml}

          <!-- Card Footer Details -->
          <div class="card-footer-stats">
            ${footerLeftHtml}
            <div class="inspect-link">
              <span>Inspect Spec</span> <i class="fa-solid fa-chevron-right"></i>
            </div>
          </div>
        </div>
      </article>
    `;
  });

  container.innerHTML = html;
}

// Render Spec Sheet Table View
function renderCarTable(cars) {
  const tbody = document.getElementById("carsTableBody");
  let html = "";

  cars.forEach(car => {
    const isMember = Boolean(car.isPackMember);
    const minVal = getCarValue(car, "minResale");
    const maxVal = getCarValue(car, "maxResale");
    const costVal = getCarValue(car, "purchasePrice");
    const avgVal = (minVal + maxVal) / 2;
    const netGain = avgVal - costVal;
    const roi = isMember ? 0 : getRoiPercent(costVal, avgVal);
    const tagClass = getCategoryTagClass(car.category);
    const packRange = getPackRangeValues(car);
    const makerNote = car.diecastBrand && car.diecastBrand !== "Hot Wheels" ? ` &bull; ${car.diecastBrand}` : "";
    const photoNote = car.photoRef ? ` &bull; Photo #${car.photoRef}` : "";

    html += `
      <tr onclick="openCarModal('${car.id}')" tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openCarModal('${car.id}');}">
        <td>
          <div class="table-car-cell">
            <div class="table-mini-badge"><i class="fa-solid ${car.bodyType === "f1" ? "fa-flag-checkered" : (car.bodyType === "truck" ? "fa-truck-pickup" : "fa-car-side")}"></i></div>
            <div>
              <div class="table-car-name">${car.name}</div>
              <div class="table-car-year">${car.year} &bull; ${car.cardType}${makerNote}${photoNote}</div>
            </div>
          </div>
        </td>
        <td><strong>${car.brand}</strong></td>
        <td><span class="category-tag-badge ${tagClass}">${car.series}</span></td>
        <td><span class="badge-tag">${car.condition.split(' ')[0]}</span></td>
        ${isMember && packRange ? `
          <td class="table-num text-muted">&mdash;</td>
          <td class="table-num text-muted" colspan="2">Included in ${car.packName} (${formatMoney(packRange.min)} &ndash; ${formatMoney(packRange.max)})</td>
          <td class="table-num text-muted">Pack Total</td>
          <td class="table-num text-muted">&mdash;</td>
          <td class="table-num text-muted">&mdash;</td>
        ` : `
          <td class="table-num">${formatMoney(costVal)}</td>
          <td class="table-num text-cyan">${formatMoney(minVal)}</td>
          <td class="table-num text-flame">${formatMoney(maxVal)}</td>
          <td class="table-num text-green">+${formatMoney(netGain)} (+${roi}%)</td>
          <td class="table-num text-gold">${formatMoney(getCarValue(car, "proj3Yr"))}</td>
          <td class="table-num text-green">${formatMoney(getCarValue(car, "proj5Yr"))}</td>
        `}
        <td>
          <button class="btn-table-inspect" onclick="event.stopPropagation(); openCarModal('${car.id}')">
            <i class="fa-solid fa-magnifying-glass"></i> View
          </button>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
}

// Sort Cars
function sortCollection(cars, sortKey) {
  const sorted = [...cars];
  switch (sortKey) {
    case "maxResale-desc":
      return sorted.sort((a, b) => getCarValue(b, "maxResale") - getCarValue(a, "maxResale"));
    case "minResale-desc":
      return sorted.sort((a, b) => getCarValue(b, "minResale") - getCarValue(a, "minResale"));
    case "minResale-asc":
      return sorted.sort((a, b) => {
        if (Boolean(a.isPackMember) !== Boolean(b.isPackMember)) return a.isPackMember ? 1 : -1;
        return getCarValue(a, "minResale") - getCarValue(b, "minResale");
      });
    case "roi-desc":
      return sorted.sort((a, b) => {
        if (Boolean(a.isPackMember) !== Boolean(b.isPackMember)) return a.isPackMember ? 1 : -1;
        const roiA = getRoiPercent(getCarValue(a, "purchasePrice"), getCarAvgValue(a));
        const roiB = getRoiPercent(getCarValue(b, "purchasePrice"), getCarAvgValue(b));
        return roiB - roiA;
      });
    case "proj5Yr-desc":
      return sorted.sort((a, b) => getCarValue(b, "proj5Yr") - getCarValue(a, "proj5Yr"));
    case "name-asc":
      return sorted.sort((a, b) => a.name.localeCompare(b.name));
    case "name-desc":
      return sorted.sort((a, b) => b.name.localeCompare(a.name));
    case "year-desc":
      return sorted.sort((a, b) => b.year - a.year);
    case "year-asc":
      return sorted.sort((a, b) => a.year - b.year);
    default:
      return sorted;
  }
}

// Filter and Process Collection Pipeline
function processCollection() {
  updateCategoryPillCounts();
  const allCars = getAllCars();

  let filtered = allCars.filter(car => {
    const matchesCategory = activeCategory === "all" || car.category === activeCategory;
    const query = searchQuery.toLowerCase().trim();
    const matchesSearch = !query || 
      car.name.toLowerCase().includes(query) ||
      car.brand.toLowerCase().includes(query) ||
      (car.diecastBrand && car.diecastBrand.toLowerCase().includes(query)) ||
      (car.packName && car.packName.toLowerCase().includes(query)) ||
      car.series.toLowerCase().includes(query) ||
      car.color.toLowerCase().includes(query) ||
      car.year.toString().includes(query) ||
      (car.photoRef && (`photo ${car.photoRef}`).includes(query));

    return matchesCategory && matchesSearch;
  });

  const sorted = sortCollection(filtered, currentSort);
  lastDisplayedCars = sorted;

  // Render Views
  renderCarCards(sorted);
  renderCarTable(sorted);
  updateLiveMetrics(sorted);
  updateChart(sorted);
}

// Chart.js Appreciation Trajectory Visualizer
function initChart(sourceCars) {
  const ctx = document.getElementById("appreciationChart");
  if (!ctx) return;

  // Destroy previous if exists
  if (appreciationChartInstance) {
    appreciationChartInstance.destroy();
  }

  const chartCars = Array.isArray(sourceCars) ? sourceCars : lastDisplayedCars;
  const symbol = CURRENCIES[currentCurrency].symbol;
  const isCompact = window.innerWidth < 640;

  if (currentChartView === "portfolio") {
    // Overall / Filtered Portfolio Curve
    const totalCost = chartCars.reduce((a, c) => a + getCarValue(c, "purchasePrice"), 0);
    const totalMin = chartCars.reduce((a, c) => a + getCarValue(c, "minResale"), 0);
    const totalMax = chartCars.reduce((a, c) => a + getCarValue(c, "maxResale"), 0);
    const totalAvg = (totalMin + totalMax) / 2;
    const total3Yr = chartCars.reduce((a, c) => a + getCarValue(c, "proj3Yr"), 0);
    const total5Yr = chartCars.reduce((a, c) => a + getCarValue(c, "proj5Yr"), 0);

    appreciationChartInstance = new Chart(ctx, {
      type: "line",
      data: {
        labels: isCompact
          ? ["Retail", "Floor", "Median", "Peak", "2029", "2031"]
          : [
              "Est. Retail Baseline",
              "Current Floor (Min)",
              "Current Median",
              "Current Peak (Max)",
              "3-Yr Forecast (2029)",
              "5-Yr Forecast (2031)"
            ],
        datasets: [
          {
            label: `Portfolio Valuation (${currentCurrency})`,
            data: [totalCost, totalMin, totalAvg, totalMax, total3Yr, total5Yr],
            borderColor: "#ff4f24",
            borderWidth: 2.5,
            backgroundColor: (context) => {
              const chart = context.chart;
              const { ctx, chartArea } = chart;
              if (!chartArea) return null;
              const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
              gradient.addColorStop(0, "rgba(255, 45, 22, 0.36)");
              gradient.addColorStop(0.5, "rgba(245, 183, 39, 0.14)");
              gradient.addColorStop(1, "rgba(34, 211, 238, 0.0)");
              return gradient;
            },
            fill: true,
            tension: 0.38,
            pointBackgroundColor: ["#94a3b8", "#22d3ee", "#f5b727", "#ff2d16", "#ffd24c", "#10b981"],
            pointBorderColor: "#0e1420",
            pointBorderWidth: 2.5,
            pointRadius: isCompact ? 5 : 6,
            pointHoverRadius: 9,
            pointHoverBorderColor: "#ffffff",
            pointHoverBorderWidth: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "rgba(9, 13, 22, 0.96)",
            titleColor: "#f8fafc",
            bodyColor: "#e2e8f0",
            borderColor: "rgba(245, 183, 39, 0.38)",
            borderWidth: 1,
            padding: 12,
            cornerRadius: 10,
            titleFont: { family: "'Outfit', sans-serif", weight: "700", size: 12 },
            bodyFont: { family: "'Space Grotesk', monospace", size: 12 },
            callbacks: {
              label: function (context) {
                return ` Estimated Value: ${formatMoney(context.parsed.y)}`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { color: "rgba(255, 255, 255, 0.04)", drawBorder: false },
            border: { display: false },
            ticks: { color: "#9aa7ba", font: { family: "'Outfit', sans-serif", weight: "500", size: isCompact ? 10 : 12 } }
          },
          y: {
            grid: { color: "rgba(255, 255, 255, 0.045)", drawBorder: false },
            border: { display: false, dash: [4, 4] },
            ticks: {
              color: "#64748b",
              font: { family: "'Space Grotesk', monospace", size: 11 },
              callback: function (val) {
                return `${symbol}${val.toLocaleString()}`;
              }
            }
          }
        }
      }
    });

  } else if (currentChartView === "topPerformers") {
    // Top 8 Performing Packages Comparison (exclude bundled pack members to avoid zeroes)
    const topCars = [...chartCars]
      .filter(c => !c.isPackMember)
      .sort((a, b) => getCarValue(b, "maxResale") - getCarValue(a, "maxResale"))
      .slice(0, 8);

    const labels = topCars.map(c => {
      const full = c.packLead ? c.packName : c.name;
      return full.length > 20 ? full.slice(0, 18) + "…" : full;
    });
    const purchaseData = topCars.map(c => getCarValue(c, "purchasePrice"));
    const minResaleData = topCars.map(c => getCarValue(c, "minResale"));
    const maxResaleData = topCars.map(c => getCarValue(c, "maxResale"));
    const proj5Data = topCars.map(c => getCarValue(c, "proj5Yr"));

    appreciationChartInstance = new Chart(ctx, {
      type: "bar",
      data: {
        labels: labels,
        datasets: [
          {
            label: "Purchase Cost",
            data: purchaseData,
            backgroundColor: "rgba(148, 163, 184, 0.38)",
            borderRadius: 5
          },
          {
            label: "Min Resale",
            data: minResaleData,
            backgroundColor: "rgba(34, 211, 238, 0.68)",
            borderRadius: 5
          },
          {
            label: "Max Resale",
            data: maxResaleData,
            backgroundColor: "rgba(255, 45, 22, 0.78)",
            borderRadius: 5
          },
          {
            label: "5-Yr Projection",
            data: proj5Data,
            backgroundColor: "rgba(245, 183, 39, 0.85)",
            borderRadius: 5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: true,
            position: "top",
            align: "end",
            labels: {
              color: "#cbd5e1",
              usePointStyle: true,
              pointStyle: "circle",
              boxWidth: 8,
              padding: 14,
              font: { family: "'Outfit', sans-serif", size: 11, weight: "600" }
            }
          },
          tooltip: {
            backgroundColor: "rgba(9, 13, 22, 0.96)",
            borderColor: "rgba(255, 255, 255, 0.16)",
            borderWidth: 1,
            padding: 11,
            cornerRadius: 10,
            titleFont: { family: "'Outfit', sans-serif", weight: "700" },
            bodyFont: { family: "'Space Grotesk', monospace", size: 12 },
            callbacks: {
              label: function (context) {
                return ` ${context.dataset.label}: ${formatMoney(context.parsed.y)}`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: {
              color: "#9aa7ba",
              font: { family: "'Outfit', sans-serif", size: 10 },
              maxRotation: 28,
              minRotation: 15
            }
          },
          y: {
            grid: { color: "rgba(255, 255, 255, 0.045)" },
            border: { display: false },
            ticks: {
              color: "#64748b",
              font: { family: "'Space Grotesk', monospace", size: 11 },
              callback: val => `${symbol}${val.toLocaleString()}`
            }
          }
        }
      }
    });

  } else if (currentChartView === "categories") {
    // Value Spread by Category
    const categoryTotals = {};
    chartCars.forEach(c => {
      const avg = getCarAvgValue(c);
      categoryTotals[c.category] = (categoryTotals[c.category] || 0) + avg;
    });

    const catLabels = {
      jdm: "J-Imports / Tuners",
      exotic: "Supercars & Exotics",
      muscle: "American Muscle",
      classic: "Vintage & Classics",
      track: "Formula 1 / Track",
      original: "HW Originals"
    };

    const keys = Object.keys(categoryTotals);
    const labels = keys.map(k => catLabels[k] || k);
    const dataValues = keys.map(k => categoryTotals[k]);

    appreciationChartInstance = new Chart(ctx, {
      type: "doughnut",
      data: {
        labels: labels,
        datasets: [{
          data: dataValues,
          backgroundColor: [
            "#22d3ee",
            "#a855f7",
            "#ff6210",
            "#f5b727",
            "#10b981",
            "#f43f5e"
          ],
          borderColor: "#0e1420",
          borderWidth: 3,
          hoverOffset: 8
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "66%",
        plugins: {
          legend: {
            position: isCompact ? "bottom" : "right",
            labels: {
              color: "#cbd5e1",
              usePointStyle: true,
              pointStyle: "circle",
              boxWidth: 9,
              padding: 14,
              font: { family: "'Outfit', sans-serif", size: 12, weight: "500" }
            }
          },
          tooltip: {
            backgroundColor: "rgba(9, 13, 22, 0.96)",
            borderColor: "rgba(255, 255, 255, 0.16)",
            borderWidth: 1,
            padding: 11,
            cornerRadius: 10,
            bodyFont: { family: "'Space Grotesk', monospace", size: 12 },
            callbacks: {
              label: function (ctx) {
                return ` ${ctx.label}: ${formatMoney(ctx.parsed)}`;
              }
            }
          }
        }
      }
    });
  }
}

function updateChart(sourceCars) {
  initChart(sourceCars);
}

// Modal Inspection Handler
window.openCarModal = function (carId) {
  const car = getAllCars().find(c => c.id === carId);
  if (!car) return;

  const modal = document.getElementById("carModal");
  const modalContent = document.getElementById("modalContent");
  const isMember = Boolean(car.isPackMember);
  const costVal = getCarValue(car, "purchasePrice");
  const minVal = getCarValue(car, "minResale");
  const maxVal = getCarValue(car, "maxResale");
  const avgVal = (minVal + maxVal) / 2;
  const netGain = avgVal - costVal;
  const roi = isMember ? 0 : getRoiPercent(costVal, avgVal);
  const tagClass = getCategoryTagClass(car.category);
  const carSvg = getCarSvg(car, true);
  const packRange = getPackRangeValues(car);
  const diecastLabel = car.diecastBrand || "Hot Wheels";
  const photoMeta = car.photoRef ? ` &bull; Photo #${car.photoRef}` : "";

  const valuationBlock = isMember && packRange ? `
        <div class="modal-resale-box">
          <div class="modal-stat-row">
            <span class="modal-stat-label">Bundled Pack:</span>
            <span class="modal-stat-val text-cyan">${car.packName} (${car.packSlot})</span>
          </div>
          <div class="modal-stat-row">
            <span class="modal-stat-label">Full Pack Resale Range:</span>
            <span class="modal-stat-val text-flame">${formatMoney(packRange.min)} &ndash; ${formatMoney(packRange.max)}</span>
          </div>
          <div class="modal-stat-row">
            <span class="modal-stat-label">Portfolio Counting:</span>
            <span class="modal-stat-val text-gold">Tracked on pack slot 1/5</span>
          </div>
        </div>
  ` : `
        <div class="modal-resale-box">
          <div class="modal-stat-row">
            <span class="modal-stat-label">Est. Retail Baseline:</span>
            <span class="modal-stat-val">${formatMoney(costVal)}</span>
          </div>
          <div class="modal-stat-row">
            <span class="modal-stat-label">${car.packLead ? "Full Pack Resale Floor (Min):" : "Estimated Resale Floor (Min):"}</span>
            <span class="modal-stat-val text-cyan">${formatMoney(minVal)}</span>
          </div>
          <div class="modal-stat-row">
            <span class="modal-stat-label">${car.packLead ? "Full Pack Resale Ceiling (Max):" : "Estimated Resale Ceiling (Max):"}</span>
            <span class="modal-stat-val text-flame">${formatMoney(maxVal)}</span>
          </div>
          <div class="modal-stat-row">
            <span class="modal-stat-label">Estimated Median Value:</span>
            <span class="modal-stat-val text-gold">${formatMoney(avgVal)}</span>
          </div>
          <div class="modal-stat-row">
            <span class="modal-stat-label">Unrealized Profit Margin:</span>
            <span class="modal-stat-val text-green">+${formatMoney(netGain)} (+${roi}%)</span>
          </div>
          <div class="modal-range-meter">
            <div class="modal-range-track"></div>
            <div class="modal-range-labels">
              <span>Floor ${formatMoney(minVal)}</span>
              <span>Median ${formatMoney(avgVal)}</span>
              <span>Peak ${formatMoney(maxVal)}</span>
            </div>
          </div>
        </div>

        <div class="modal-projections-table">
          <div class="proj-card">
            <div class="proj-title">3-Year Trajectory (2029)</div>
            <div class="proj-val text-gold">${formatMoney(getCarValue(car, "proj3Yr"))}</div>
            <span class="proj-roi">+${getRoiPercent(costVal, getCarValue(car, "proj3Yr"))}% ROI</span>
          </div>
          <div class="proj-card">
            <div class="proj-title">5-Year Trajectory (2031)</div>
            <div class="proj-val text-green">${formatMoney(getCarValue(car, "proj5Yr"))}</div>
            <span class="proj-roi">+${getRoiPercent(costVal, getCarValue(car, "proj5Yr"))}% ROI</span>
          </div>
        </div>
  `;

  modalContent.innerHTML = `
    <div class="modal-grid">
      <!-- Left Chamber -->
      <div class="modal-chamber-stage">
        ${carSvg}
        <div class="modal-condition-tag">
          <i class="fa-solid fa-circle-check"></i> ${car.condition}
        </div>
      </div>

      <!-- Right Specification Details -->
      <div class="modal-info-panel">
        <div class="modal-meta-header">
          <span class="category-tag-badge ${tagClass}">${car.series}</span>
          <h2 class="modal-model-title">${car.name}</h2>
          <div class="modal-series-sub">
            ${diecastLabel} &bull; ${car.brand} &bull; Model Year ${car.year}${photoMeta}
          </div>
        </div>

        <div class="modal-specs-chips">
          <span class="modal-spec-chip"><i class="fa-solid fa-palette"></i> <strong>${car.color}</strong></span>
          <span class="modal-spec-chip"><i class="fa-solid fa-box-open"></i> <strong>${car.cardType}</strong></span>
          ${car.rarity ? `<span class="modal-spec-chip"><i class="fa-solid fa-star text-gold"></i> <strong>${car.rarity}</strong></span>` : ""}
        </div>

        ${valuationBlock}

        <!-- Collector Commentary -->
        <p class="modal-desc">
          <strong>Collector Notes:</strong> ${car.description}
        </p>
      </div>
    </div>
  `;

  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
};

function closeModal() {
  const modal = document.getElementById("carModal");
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
}

// Add Car Modal Handlers
function openAddCarModal() {
  const modal = document.getElementById("addCarModal");
  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
  document.getElementById("newCarName").focus();
}

function closeAddCarModal() {
  const modal = document.getElementById("addCarModal");
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
}

// Remove Custom Car Handler
window.removeCustomCar = async function(event, carId) {
  event.stopPropagation();
  const car = customCars.find(c => c.id === carId);
  const carName = car ? car.name : "casting";
  if (!confirm(`Are you sure you want to remove "${carName}" from your vault collection?`)) return;

  const client = window.supabaseVault ? window.supabaseVault.getClient() : null;
  if (currentUser && currentUser.isCloud && client && car && car.isCloud) {
    try {
      const { error } = await client.from("user_cars").delete().eq("id", carId);
      if (error) throw error;
      customCars = customCars.filter(c => c.id !== carId);
      showToast(`Removed "${carName}" from cloud vault`, "fa-trash-can");
    } catch (err) {
      console.error("Failed to delete cloud car:", err);
      showToast(`Error deleting car: ${err.message}`, "fa-triangle-exclamation");
    }
  } else {
    customCars = customCars.filter(c => c.id !== carId);
    saveCustomCars();
    showToast(`Removed "${carName}" from vault`, "fa-trash-can");
  }

  processCollection();
};

// Export Vault Data
function exportVaultData() {
  const allCars = getAllCars();
  const totalPackages = allCars.filter(c => !c.isPackMember).length;
  const totalPurchase = allCars.reduce((a, c) => a + (c.purchasePrice || 0), 0);
  const totalMin = allCars.reduce((a, c) => a + (c.minResale || 0), 0);
  const totalMax = allCars.reduce((a, c) => a + (c.maxResale || 0), 0);
  const totalAvg = (totalMin + totalMax) / 2;

  const totalMinINR = allCars.reduce((a, c) => a + (typeof c.minResaleINR === "number" ? c.minResaleINR : (c.minResale || 0) * CURRENCIES.INR.rate), 0);
  const totalMaxINR = allCars.reduce((a, c) => a + (typeof c.maxResaleINR === "number" ? c.maxResaleINR : (c.maxResale || 0) * CURRENCIES.INR.rate), 0);
  const totalAvgINR = (totalMinINR + totalMaxINR) / 2;

  const exportPayload = {
    exportedAt: new Date().toISOString(),
    portfolioSummary: {
      totalVehicles: allCars.length,
      totalPackages,
      baselineInvestmentUSD: Math.round(totalPurchase * 100) / 100,
      estimatedMinResaleUSD: Math.round(totalMin * 100) / 100,
      estimatedMaxResaleUSD: Math.round(totalMax * 100) / 100,
      estimatedMedianResaleUSD: Math.round(totalAvg * 100) / 100,
      estimatedMinResaleINR: Math.round(totalMinINR),
      estimatedMaxResaleINR: Math.round(totalMaxINR),
      estimatedMedianResaleINR: Math.round(totalAvgINR),
      estimatedAppreciationROI: `+${getRoiPercent(totalPurchase, totalAvg)}%`
    },
    collection: allCars
  };

  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(exportPayload, null, 2));
  const downloadAnchor = document.createElement("a");
  downloadAnchor.setAttribute("href", dataStr);
  downloadAnchor.setAttribute("download", `HotWheels_Vault_Portfolio_${new Date().toISOString().split("T")[0]}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
}

// Event Listeners & Bootstrapping
document.addEventListener("DOMContentLoaded", () => {
  // Search input
  const searchInput = document.getElementById("searchInput");
  const clearBtn = document.getElementById("clearSearchBtn");
  const searchBox = searchInput.closest(".search-box");

  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    clearBtn.style.display = searchQuery ? "flex" : "none";
    if (searchBox) searchBox.classList.toggle("has-value", Boolean(searchQuery));
    processCollection();
  });

  clearBtn.addEventListener("click", () => {
    searchInput.value = "";
    searchQuery = "";
    clearBtn.style.display = "none";
    if (searchBox) searchBox.classList.remove("has-value");
    processCollection();
  });

  // Sticky Header elevation on scroll
  const appHeader = document.getElementById("appHeader");
  if (appHeader) {
    const syncHeaderScroll = () => appHeader.classList.toggle("scrolled", window.scrollY > 12);
    window.addEventListener("scroll", syncHeaderScroll, { passive: true });
    syncHeaderScroll();
  }

  // Category filter pills
  const filterPills = document.querySelectorAll(".filter-pill");
  filterPills.forEach(pill => {
    pill.addEventListener("click", () => {
      filterPills.forEach(p => p.classList.remove("active"));
      pill.classList.add("active");
      activeCategory = pill.dataset.category;
      processCollection();
    });
  });

  // Sorter
  const sortSelect = document.getElementById("sortSelect");
  sortSelect.addEventListener("change", (e) => {
    currentSort = e.target.value;
    processCollection();
  });

  // Currency Selector
  const currencySelect = document.getElementById("currencySelect");
  currencySelect.addEventListener("change", (e) => {
    currentCurrency = e.target.value;
    processCollection();
  });

  // Chart Tabs
  const chartTabs = document.querySelectorAll(".chart-tab");
  chartTabs.forEach(tab => {
    tab.addEventListener("click", () => {
      chartTabs.forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      currentChartView = tab.dataset.view;
      initChart();
    });
  });

  // View Switcher (Grid vs Table)
  const viewGridBtn = document.getElementById("viewGridBtn");
  const viewTableBtn = document.getElementById("viewTableBtn");
  const cardGridView = document.getElementById("cardGridView");
  const tableListView = document.getElementById("tableListView");

  viewGridBtn.addEventListener("click", () => {
    viewGridBtn.classList.add("active");
    viewTableBtn.classList.remove("active");
    cardGridView.style.display = "block";
    tableListView.style.display = "none";
  });

  viewTableBtn.addEventListener("click", () => {
    viewTableBtn.classList.add("active");
    viewGridBtn.classList.remove("active");
    cardGridView.style.display = "none";
    tableListView.style.display = "block";
  });

  // Modal close for Car Details
  document.getElementById("closeModalBtn").addEventListener("click", closeModal);
  document.getElementById("carModal").addEventListener("click", (e) => {
    if (e.target.id === "carModal") closeModal();
  });
  
  // Add Car Modal Listeners
  const openAddCarBtn = document.getElementById("openAddCarModalBtn");
  const closeAddCarBtn = document.getElementById("closeAddCarModalBtn");
  const cancelAddCarBtn = document.getElementById("cancelAddCarBtn");
  const addCarModal = document.getElementById("addCarModal");
  const addCarForm = document.getElementById("addCarForm");
  const autoCalcBtn = document.getElementById("autoCalcProjectionsBtn");

  if (openAddCarBtn) openAddCarBtn.addEventListener("click", openAddCarModal);
  if (closeAddCarBtn) closeAddCarBtn.addEventListener("click", closeAddCarModal);
  if (cancelAddCarBtn) cancelAddCarBtn.addEventListener("click", closeAddCarModal);

  if (addCarModal) {
    addCarModal.addEventListener("click", (e) => {
      if (e.target.id === "addCarModal") closeAddCarModal();
    });
  }

  // Global ESC handler
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeModal();
      closeAddCarModal();
    }
  });

  // Auto-calculate Projections helper
  if (autoCalcBtn) {
    autoCalcBtn.addEventListener("click", () => {
      const minVal = parseFloat(document.getElementById("newCarMinResale").value) || 5;
      const maxVal = parseFloat(document.getElementById("newCarMaxResale").value) || 12;
      const ceiling = Math.max(minVal, maxVal);
      document.getElementById("newCarProj3Yr").value = (ceiling * 1.55).toFixed(2);
      document.getElementById("newCarProj5Yr").value = (ceiling * 2.25).toFixed(2);
      showToast("Calculated 3 & 5-year projections based on resale ceiling", "fa-wand-magic-sparkles");
    });
  }

  // Add Car Form Submission
  if (addCarForm) {
    addCarForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("newCarName").value.trim().toUpperCase();
      const brand = document.getElementById("newCarBrand").value.trim();
      const year = parseInt(document.getElementById("newCarYear").value, 10) || new Date().getFullYear();
      const category = document.getElementById("newCarCategory").value;
      const series = document.getElementById("newCarSeries").value.trim() || "HW Collector Series";
      const color = document.getElementById("newCarColor").value.trim() || "Collector Edition";
      const cardType = document.getElementById("newCarCardType").value;
      const purchasePrice = parseFloat(document.getElementById("newCarPurchase").value) || 1.50;
      const minResale = parseFloat(document.getElementById("newCarMinResale").value) || 5.00;
      const maxResale = parseFloat(document.getElementById("newCarMaxResale").value) || 12.00;
      const proj3Yr = parseFloat(document.getElementById("newCarProj3Yr").value) || (maxResale * 1.55);
      const proj5Yr = parseFloat(document.getElementById("newCarProj5Yr").value) || (maxResale * 2.25);
      const desc = document.getElementById("newCarDesc").value.trim() || `${name} (${year}) added to vault collection.`;
      const carIcon = category === "track" ? "sauber-f1" : (category === "muscle" ? "charger" : "supra");

      const client = window.supabaseVault ? window.supabaseVault.getClient() : null;
      if (currentUser && client) {
        try {
          const payload = {
            user_id: currentUser.id,
            name,
            brand,
            year,
            category,
            series,
            color,
            card_type: cardType,
            condition: "Mint On Card (MOC 10/10)",
            purchase_price: purchasePrice,
            min_resale: minResale,
            max_resale: maxResale,
            proj_3yr: proj3Yr,
            proj_5yr: proj5Yr,
            description: desc,
            car_icon: carIcon,
            rarity: "Custom Vault Addition"
          };

          const { data, error } = await client.from("user_cars").insert([payload]).select();
          if (error) throw error;

          if (data && data.length > 0) {
            const inserted = data[0];
            customCars.unshift({
              id: inserted.id,
              name: inserted.name,
              year: inserted.year,
              brand: inserted.brand,
              series: inserted.series,
              category: inserted.category,
              color: inserted.color,
              cardType: inserted.card_type,
              condition: inserted.condition,
              purchasePrice: parseFloat(inserted.purchase_price),
              minResale: parseFloat(inserted.min_resale),
              maxResale: parseFloat(inserted.max_resale),
              proj3Yr: parseFloat(inserted.proj_3yr),
              proj5Yr: parseFloat(inserted.proj_5yr),
              rarity: inserted.rarity,
              carIcon: inserted.car_icon,
              description: inserted.description,
              isCustom: true,
              isCloud: true
            });
          }
          showToast(`🏎️ Saved "${name}" to your Supabase Cloud Vault!`);
        } catch (err) {
          console.error("Cloud insert error:", err);
          showToast(`Cloud save notice: ${err.message}. Storing in local vault.`, "fa-triangle-exclamation");
          const newCar = {
            id: "custom-" + Date.now(),
            name, year, brand, series, category, color, cardType,
            condition: "Mint On Card (MOC 10/10)",
            purchasePrice, minResale, maxResale, proj3Yr, proj5Yr,
            rarity: "Custom Vault Addition", carIcon, description: desc, isCustom: true
          };
          customCars.unshift(newCar);
          saveCustomCars();
        }
      } else {
        // Guest mode / local storage
        const newCar = {
          id: "custom-" + Date.now(),
          name, year, brand, series, category, color, cardType,
          condition: "Mint On Card (MOC 10/10)",
          purchasePrice, minResale, maxResale, proj3Yr, proj5Yr,
          rarity: "Custom Vault Addition", carIcon, description: desc, isCustom: true
        };
        customCars.unshift(newCar);
        saveCustomCars();
        showToast(`🏎️ Added "${name}" to your Hot Wheels Vault!`);
      }

      closeAddCarModal();
      addCarForm.reset();
      processCollection();
    });
  }

  // Reset search button inside no-results
  document.getElementById("resetSearchBtn").addEventListener("click", () => {
    searchInput.value = "";
    searchQuery = "";
    clearBtn.style.display = "none";
    if (searchBox) searchBox.classList.remove("has-value");
    activeCategory = "all";
    filterPills.forEach(p => p.classList.remove("active"));
    document.querySelector('.filter-pill[data-category="all"]').classList.add("active");
    processCollection();
  });

  // ==========================================================================
  // AUTHENTICATION & USER VAULT CONTROLLERS
  // ==========================================================================

  const authModal = document.getElementById("authModal");
  const openAuthModalBtn = document.getElementById("openAuthModalBtn");
  const closeAuthModalBtn = document.getElementById("closeAuthModalBtn");
  const userProfilePill = document.getElementById("userProfilePill");
  const userDisplayName = document.getElementById("userDisplayName");
  const userAvatar = document.getElementById("userAvatar");
  const userTierBadge = document.getElementById("userTierBadge");
  const logoutBtn = document.getElementById("logoutBtn");
  const authFeedbackBanner = document.getElementById("authFeedbackBanner");
  const cloudStatusPill = document.getElementById("cloudStatusPill");
  const cloudStatusText = document.getElementById("cloudStatusText");

  // Auth Tabs
  const authTabBtns = document.querySelectorAll(".auth-tab-btn");
  const signInForm = document.getElementById("signInForm");
  const signUpForm = document.getElementById("signUpForm");
  const supabaseConfigForm = document.getElementById("supabaseConfigForm");

  function showAuthBanner(message, isError = true) {
    if (!authFeedbackBanner) return;
    authFeedbackBanner.className = `auth-feedback-banner ${isError ? "error" : "success"}`;
    authFeedbackBanner.innerHTML = `
      <i class="fa-solid ${isError ? "fa-circle-exclamation" : "fa-circle-check"}"></i>
      <span>${message}</span>
    `;
    authFeedbackBanner.style.display = "flex";
  }

  function clearAuthBanner() {
    if (authFeedbackBanner) {
      authFeedbackBanner.style.display = "none";
      authFeedbackBanner.innerHTML = "";
    }
  }

  function updateCloudStatus() {
    const isConfigured = window.supabaseVault && window.supabaseVault.isConfigured();
    if (cloudStatusPill && cloudStatusText) {
      if (isConfigured) {
        cloudStatusPill.className = "cloud-status-pill status-ready";
        cloudStatusText.textContent = currentUser?.isCloud ? "Supabase Cloud Active" : "Supabase Cloud Ready";
      } else {
        cloudStatusPill.className = "cloud-status-pill status-ready";
        cloudStatusText.textContent = currentUser ? "Local Vault Active" : "Local Vault (Ready)";
      }
    }
  }

  // Unified User Session Updater - Guarantees User Name & Avatar Visibility
  function handleUserUpdate(user, isCloud = false) {
    if (user) {
      const rawName = user.displayName || 
                      user.user_metadata?.display_name || 
                      user.user_metadata?.name || 
                      (user.email ? user.email.split("@")[0] : "Collector");

      // Clean, capitalized display name
      const cleanName = rawName.charAt(0).toUpperCase() + rawName.slice(1);

      currentUser = {
        id: user.id,
        email: user.email || `${cleanName.toLowerCase()}@vault.local`,
        displayName: cleanName,
        isCloud: isCloud
      };

      // 1. Explicitly update the User Name in the header
      if (userDisplayName) {
        userDisplayName.textContent = cleanName;
        userDisplayName.title = `Logged in as: ${currentUser.email} (${cleanName})`;
      }

      // 2. Render Avatar with bold initial letter
      if (userAvatar) {
        const initial = cleanName.charAt(0).toUpperCase();
        userAvatar.innerHTML = `<span style="font-weight: 800; font-size: 0.92rem; color: #fff;">${initial}</span>`;
      }

      // 3. Render Tier Badge
      if (userTierBadge) {
        userTierBadge.innerHTML = isCloud 
          ? `<i class="fa-solid fa-cloud"></i> Cloud Vault` 
          : `<i class="fa-solid fa-shield-halved"></i> Collector Vault`;
      }

      // 4. Toggle Header Elements
      if (openAuthModalBtn) openAuthModalBtn.style.display = "none";
      if (userProfilePill) {
        userProfilePill.style.display = "inline-flex";
        userProfilePill.style.visibility = "visible";
      }
    } else {
      currentUser = null;
      if (openAuthModalBtn) openAuthModalBtn.style.display = "inline-flex";
      if (userProfilePill) userProfilePill.style.display = "none";
    }

    updateCloudStatus();
    syncUserCollection();
  }

  function openAuthModal(defaultTab = "signin") {
    clearAuthBanner();
    updateCloudStatus();
    switchAuthTab(defaultTab);
    if (authModal) {
      authModal.classList.add("open");
      authModal.setAttribute("aria-hidden", "false");
    }
  }

  function closeAuthModal() {
    if (authModal) {
      authModal.classList.remove("open");
      authModal.setAttribute("aria-hidden", "true");
    }
  }

  function switchAuthTab(tabKey) {
    clearAuthBanner();
    authTabBtns.forEach(btn => {
      btn.classList.toggle("active", btn.dataset.tab === tabKey);
    });

    if (signInForm) signInForm.style.display = tabKey === "signin" ? "block" : "none";
    if (signUpForm) signUpForm.style.display = tabKey === "signup" ? "block" : "none";
    if (supabaseConfigForm) supabaseConfigForm.style.display = tabKey === "config" ? "block" : "none";

    if (tabKey === "config" && window.supabaseVault) {
      const config = window.supabaseVault.getConfig();
      const urlInput = document.getElementById("supabaseUrlInput");
      const keyInput = document.getElementById("supabaseAnonKeyInput");
      if (urlInput) urlInput.value = config.url || "";
      if (keyInput) keyInput.value = config.anonKey || "";
    }
  }

  authTabBtns.forEach(btn => {
    btn.addEventListener("click", () => switchAuthTab(btn.dataset.tab));
  });

  if (openAuthModalBtn) openAuthModalBtn.addEventListener("click", () => openAuthModal("signin"));
  if (closeAuthModalBtn) closeAuthModalBtn.addEventListener("click", closeAuthModal);

  if (authModal) {
    authModal.addEventListener("click", (e) => {
      if (e.target.id === "authModal" || e.target.classList.contains("modal-backdrop")) {
        closeAuthModal();
      }
    });
  }

  // Password visibility toggle
  document.querySelectorAll(".btn-toggle-pwd").forEach(btn => {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.target;
      const input = document.getElementById(targetId);
      if (!input) return;
      const isPwd = input.type === "password";
      input.type = isPwd ? "text" : "password";
      btn.innerHTML = `<i class="fa-solid ${isPwd ? "fa-eye-slash" : "fa-eye"}"></i>`;
    });
  });

  // Supabase Config Form Handler
  if (supabaseConfigForm) {
    supabaseConfigForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const url = document.getElementById("supabaseUrlInput").value.trim();
      const key = document.getElementById("supabaseAnonKeyInput").value.trim();

      try {
        window.supabaseVault.saveConfig(url, key);
        updateCloudStatus();
        showAuthBanner("Supabase credentials saved & client re-initialized!", false);
        showToast("Connected to Supabase Cloud!", "fa-circle-check");
        initAuthEngine();
      } catch (err) {
        showAuthBanner(err.message, true);
      }
    });

    const clearConfigBtn = document.getElementById("clearConfigBtn");
    if (clearConfigBtn) {
      clearConfigBtn.addEventListener("click", () => {
        window.supabaseVault.clearConfig();
        document.getElementById("supabaseUrlInput").value = "";
        document.getElementById("supabaseAnonKeyInput").value = "";
        updateCloudStatus();
        showAuthBanner("Credentials reset to defaults.", false);
        showToast("Reset Supabase credentials", "fa-arrow-rotate-left");
      });
    }
  }

  // Unified Sign In Handler (Supabase Cloud + Local Vault Fallback)
  if (signInForm) {
    signInForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearAuthBanner();

      const email = document.getElementById("signInEmail").value.trim();
      const password = document.getElementById("signInPassword").value;
      const submitBtn = document.getElementById("submitSignInBtn");

      submitBtn.disabled = true;
      submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Accessing Vault...`;

      try {
        const isCloudConfigured = window.supabaseVault && window.supabaseVault.isConfigured();
        const client = isCloudConfigured ? window.supabaseVault.getClient() : null;

        if (client) {
          // 1. Authenticate with Supabase Cloud
          const { data, error } = await client.auth.signInWithPassword({ email, password });
          if (error) throw error;
          handleUserUpdate(data.user, true);
          showToast(`🏎️ Welcome back, ${currentUser.displayName}!`, "fa-user-check");
        } else {
          // 2. Authenticate with Local Vault
          const user = LocalAuthManager.signIn(email, password);
          handleUserUpdate(user, false);
          showToast(`🏎️ Welcome back, ${user.displayName}!`, "fa-user-check");
        }

        closeAuthModal();
        signInForm.reset();
      } catch (err) {
        console.error("Sign in failed:", err);
        showAuthBanner(err.message || "Failed to sign in. Please verify your email and password.", true);
      } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<i class="fa-solid fa-bolt"></i> Access My Vault`;
      }
    });
  }

  // Unified Sign Up Handler (Supabase Cloud + Local Vault Fallback)
  if (signUpForm) {
    signUpForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearAuthBanner();

      const email = document.getElementById("signUpEmail").value.trim();
      const displayName = document.getElementById("signUpDisplayName").value.trim() || email.split("@")[0];
      const password = document.getElementById("signUpPassword").value;
      const submitBtn = document.getElementById("submitSignUpBtn");

      submitBtn.disabled = true;
      submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Creating Account...`;

      try {
        const isCloudConfigured = window.supabaseVault && window.supabaseVault.isConfigured();
        const client = isCloudConfigured ? window.supabaseVault.getClient() : null;

        if (client) {
          // 1. Register with Supabase Cloud
          const { data, error } = await client.auth.signUp({
            email,
            password,
            options: {
              data: { display_name: displayName }
            }
          });
          if (error) throw error;

          if (data.user && !data.session) {
            showAuthBanner("Account registered! Please check your email to verify before signing in.", false);
          } else {
            handleUserUpdate(data.user, true);
            closeAuthModal();
            signUpForm.reset();
            showToast(`🏎️ Vault created for ${displayName}!`, "fa-champagne-glasses");
          }
        } else {
          // 2. Register with Local Vault
          const user = LocalAuthManager.signUp(email, password, displayName);
          handleUserUpdate(user, false);
          closeAuthModal();
          signUpForm.reset();
          showToast(`🏎️ Vault created for ${user.displayName}!`, "fa-champagne-glasses");
        }
      } catch (err) {
        console.error("Sign up failed:", err);
        showAuthBanner(err.message || "Failed to register account.", true);
      } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<i class="fa-solid fa-user-check"></i> Register Vault Account`;
      }
    });
  }

  // Logout Handler
  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      const client = window.supabaseVault ? window.supabaseVault.getClient() : null;
      if (currentUser?.isCloud && client) {
        try {
          await client.auth.signOut();
        } catch (err) {
          console.warn("Cloud sign out note:", err);
        }
      }
      LocalAuthManager.signOut();
      handleUserUpdate(null);
      showToast("Signed out from Collector Vault", "fa-right-from-bracket");
    });
  }

  // Auth Engine Initializer
  function initAuthEngine() {
    updateCloudStatus();
    const isCloudConfigured = window.supabaseVault && window.supabaseVault.isConfigured();
    const client = isCloudConfigured ? window.supabaseVault.getClient() : null;

    if (client) {
      // Check active Supabase session
      client.auth.getSession().then(({ data: { session } }) => {
        if (session && session.user) {
          handleUserUpdate(session.user, true);
        } else {
          checkLocalSession();
        }
      }).catch(() => {
        checkLocalSession();
      });

      // Listen for cloud session changes
      client.auth.onAuthStateChange((_event, session) => {
        if (session && session.user) {
          handleUserUpdate(session.user, true);
        } else {
          checkLocalSession();
        }
      });
    } else {
      checkLocalSession();
    }
  }

  function checkLocalSession() {
    const localUser = LocalAuthManager.getSession();
    if (localUser) {
      handleUserUpdate(localUser, false);
    } else {
      handleUserUpdate(null);
    }
  }

  // Global keyboard shortcuts (ESC closes modals, '/' focuses search)
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeModal();
      closeAddCarModal();
      closeAuthModal();
    } else if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const tag = (document.activeElement && document.activeElement.tagName) || "";
      if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
        e.preventDefault();
        searchInput.focus();
      }
    }
  });

  // Export Portfolio Data
  const exportBtn = document.getElementById("exportPortfolioBtn");
  if (exportBtn) {
    exportBtn.addEventListener("click", () => {
      exportVaultData();
      showToast("Vault portfolio exported as JSON", "fa-file-arrow-down");
    });
  }

  // Initialize
  initAuthEngine();
  processCollection();
});

