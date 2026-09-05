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
  initChart();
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

// SVG Silhouette Generator for realistic diecast representations
function getCarSvg(car, isModal = false) {
  const colorMap = {
    "Renaissance Red / Advan Livery": "#dc2626",
    "Silver Metallic / Clean Stock": "#94a3b8",
    "Championship White": "#f8fafc",
    "Matte Electric Blue / Dirt Decals": "#0284c7",
    "Matte Black & Gold Flames": "#1e293b",
    "TorRed with Satin Black Hood": "#e11d48",
    "Two-Tone Seafoam Green & Ivory": "#14b8a6",
    "Candy Deep Burgundy / Chrome Trim": "#831843",
    "Acid Lime Green / Falken Tires": "#84cc16",
    "Gulf Satin Sky Blue / Orange Stripe": "#38bdf8",
    "Diamond White / Texaco Tribute": "#f1f5f9",
    "Gloss Midnight Blue / Super Stock": "#1e3a8a",
    "Gloss Black with Chrome Batwing Fins": "#0f172a",
    "Metallic Purple / Aztec Pinstriping": "#7e22ce",
    "Aqua Blue / Pinstripe Roof": "#06b6d4",
    "Wimbledon White / Matte Black Hood": "#f8fafc",
    "Olympic Blue with Twin White Stripes": "#0ea5e9",
    "Canary Yellow / Carbon Fiber Hood": "#eab308",
    "Metalflake Silver / Bisimoto Tribute": "#64748b",
    "Python Green / Agate Grey Trim": "#16a34a",
    "Argento Centenario / Yellow Aero Accent": "#475569",
    "Alpine White with M-Motorsport Stripes": "#f8fafc",
    "Williams Renault Metallic Yellow & Carbon": "#ca8a04",
    "Official Multi-Team Livery Box Set": "#dc2626",
    "Lime Essence Racing Green": "#10b981",
    "Heritage French Racing Blue": "#2563eb",
    "Tartane Red with Union Jack Roof": "#b91c1c",
    "Desert Sand Matte / Twin Aero Screens": "#d97706",
    "Fluorescent Neon Green & Carbon Black": "#22c55e",
    "Verde Chiaro Racing Green / Gold Wheels": "#059669",
    "Guards Red / Teledial Wheels": "#ef4444",
    "Tuxedo Gloss Black / Suicide Doors": "#090d16",
    "Cardinal Red / Caliente White Stripes": "#b91c1c",
    "Norfolk Mustard Yellow / Black Track Aero": "#eab308"
  };

  const primaryColor = colorMap[car.color] || "#ff2800";
  const accentColor = car.category === "track" ? "#00f0ff" : "#ffb703";

  // Specialized SVG profiles based on vehicle body type
  if (car.category === "track" || car.id === "hw-29") {
    // Open-wheel Formula 1 profile
    return `
      <svg class="${isModal ? 'modal-car-svg' : 'car-vector-svg'}" viewBox="0 0 320 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="f1Grad-${car.id}" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#090d16" />
            <stop offset="60%" stop-color="${primaryColor}" />
            <stop offset="100%" stop-color="${accentColor}" />
          </linearGradient>
          <radialGradient id="tireGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#475569" />
            <stop offset="70%" stop-color="#0f172a" />
            <stop offset="100%" stop-color="#020617" />
          </radialGradient>
        </defs>
        <!-- Ground Shadow -->
        <ellipse cx="160" cy="88" rx="145" ry="8" fill="rgba(0,0,0,0.5)" filter="blur(4px)" />
        <!-- Front Wing & Nosecone -->
        <path d="M10 70 L55 68 L100 52 L170 50 L200 40 L240 40 L280 48 L310 48 L315 54 L305 60 L240 60 L180 62 L90 74 Z" fill="url(#f1Grad-${car.id})" />
        <!-- Rear Wing Elements -->
        <rect x="12" y="32" width="28" height="8" rx="2" fill="#0f172a" />
        <rect x="24" y="40" width="8" height="28" fill="#1e293b" />
        <rect x="8" y="24" width="38" height="6" rx="2" fill="${accentColor}" />
        <!-- Halo & Cockpit -->
        <path d="M175 48 C185 36 210 36 220 48 Z" fill="#020617" />
        <path d="M182 46 Q200 38 215 46" stroke="#00f0ff" stroke-width="3" stroke-linecap="round" fill="none" />
        <!-- Helmet -->
        <circle cx="195" cy="43" r="6" fill="#f59e0b" />
        <!-- Sidepod Air Intakes -->
        <path d="M140 55 L210 52 L225 65 L135 68 Z" fill="#1e293b" opacity="0.8" />
        <!-- Racing Livery Stripes -->
        <path d="M80 68 L220 54" stroke="${accentColor}" stroke-width="3" stroke-linecap="round" />
        <path d="M110 65 L170 56" stroke="#ffffff" stroke-width="1.5" stroke-dasharray="4 3" />
        <!-- Front Wheel Assembly -->
        <circle cx="265" cy="68" r="22" fill="url(#tireGrad)" stroke="#334155" stroke-width="2" />
        <circle cx="265" cy="68" r="10" fill="#020617" stroke="${accentColor}" stroke-width="2" />
        <!-- Rear Wheel Assembly -->
        <circle cx="65" cy="68" r="24" fill="url(#tireGrad)" stroke="#334155" stroke-width="2" />
        <circle cx="65" cy="68" r="11" fill="#020617" stroke="${accentColor}" stroke-width="2" />
        <circle cx="65" cy="68" r="3" fill="#ff2800" />
        <circle cx="265" cy="68" r="3" fill="#ff2800" />
      </svg>
    `;
  } else if (car.id === "hw-24") {
    // Formula 1 5-Pack Special Collector Box
    return `
      <svg class="${isModal ? 'modal-car-svg' : 'car-vector-svg'}" viewBox="0 0 320 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="boxGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#1e1b4b" />
            <stop offset="50%" stop-color="#0f172a" />
            <stop offset="100%" stop-color="#172554" />
          </linearGradient>
        </defs>
        <ellipse cx="160" cy="88" rx="140" ry="7" fill="rgba(0,0,0,0.6)" />
        <rect x="25" y="16" width="270" height="66" rx="8" fill="url(#boxGrad)" stroke="#f59e0b" stroke-width="2" />
        <rect x="35" y="24" width="46" height="48" rx="4" fill="#020617" stroke="#334155" />
        <rect x="87" y="24" width="46" height="48" rx="4" fill="#020617" stroke="#334155" />
        <rect x="139" y="24" width="46" height="48" rx="4" fill="#020617" stroke="#334155" />
        <rect x="191" y="24" width="46" height="48" rx="4" fill="#020617" stroke="#334155" />
        <rect x="243" y="24" width="46" height="48" rx="4" fill="#020617" stroke="#334155" />
        <!-- Miniature Cars inside Box -->
        <circle cx="58" cy="48" r="8" fill="#ef4444" />
        <circle cx="110" cy="48" r="8" fill="#3b82f6" />
        <circle cx="162" cy="48" r="8" fill="#10b981" />
        <circle cx="214" cy="48" r="8" fill="#f59e0b" />
        <circle cx="266" cy="48" r="8" fill="#8b5cf6" />
        <text x="160" y="80" text-anchor="middle" fill="#f8fafc" font-size="9" font-weight="bold" font-family="'Space Grotesk', sans-serif">★ 5-PACK GRAND PRIX COLLECTOR SET ★</text>
      </svg>
    `;
  } else if (car.category === "classic" || car.category === "muscle") {
    // American Muscle / Classic Long-Hood Coupe Profile
    return `
      <svg class="${isModal ? 'modal-car-svg' : 'car-vector-svg'}" viewBox="0 0 320 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="muscleGrad-${car.id}" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#0f172a" />
            <stop offset="35%" stop-color="${primaryColor}" />
            <stop offset="100%" stop-color="${primaryColor}" />
          </linearGradient>
          <radialGradient id="chromeWheel" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#ffffff" />
            <stop offset="45%" stop-color="#94a3b8" />
            <stop offset="70%" stop-color="#334155" />
            <stop offset="100%" stop-color="#0f172a" />
          </radialGradient>
        </defs>
        <!-- Ground Shadow -->
        <ellipse cx="160" cy="86" rx="140" ry="7" fill="rgba(0,0,0,0.5)" filter="blur(3px)" />
        <!-- Car Main Body -->
        <path d="M18 68 L28 48 L75 42 L115 30 L200 30 L250 44 L302 46 L308 55 L305 68 L285 70 C280 58 245 58 240 70 L135 70 C130 58 95 58 90 70 Z" fill="url(#muscleGrad-${car.id})" />
        <!-- Roof and Windows -->
        <path d="M120 33 L195 33 L235 44 L110 44 Z" fill="#0f172a" opacity="0.85" />
        <path d="M125 35 L165 35 L165 43 L115 43 Z" fill="#38bdf8" opacity="0.45" />
        <path d="M172 35 L193 35 L228 43 L172 43 Z" fill="#38bdf8" opacity="0.4" />
        <!-- Muscle Hood Scoop & Chrome Trim -->
        <path d="M225 42 L260 40 L260 44 Z" fill="#0f172a" />
        <line x1="22" y1="65" x2="305" y2="65" stroke="#e2e8f0" stroke-width="1.5" opacity="0.7" />
        <!-- Rear Wheel -->
        <circle cx="112" cy="68" r="18" fill="url(#chromeWheel)" stroke="#64748b" stroke-width="2" />
        <circle cx="112" cy="68" r="8" fill="#f8fafc" />
        <!-- Front Wheel -->
        <circle cx="262" cy="68" r="18" fill="url(#chromeWheel)" stroke="#64748b" stroke-width="2" />
        <circle cx="262" cy="68" r="8" fill="#f8fafc" />
      </svg>
    `;
  } else {
    // Modern GT / Supercar / JDM Sleek Aerodynamic Profile
    return `
      <svg class="${isModal ? 'modal-car-svg' : 'car-vector-svg'}" viewBox="0 0 320 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="gtGrad-${car.id}" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#020617" />
            <stop offset="30%" stop-color="${primaryColor}" />
            <stop offset="85%" stop-color="${primaryColor}" />
            <stop offset="100%" stop-color="#1e293b" />
          </linearGradient>
          <radialGradient id="tunerRim" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#f59e0b" />
            <stop offset="60%" stop-color="#0f172a" />
            <stop offset="100%" stop-color="#020617" />
          </radialGradient>
        </defs>
        <!-- Ground Shadow -->
        <ellipse cx="160" cy="85" rx="142" ry="7" fill="rgba(0,0,0,0.55)" filter="blur(3px)" />
        <!-- Rear Aerodynamic Spoiler Wing -->
        <path d="M16 38 L42 38 L35 48 L22 48 Z" fill="#0f172a" />
        <rect x="25" y="44" width="4" height="14" fill="#334155" />
        <!-- Aerodynamic Body Contour -->
        <path d="M22 66 L30 52 L68 46 L108 34 L175 32 L225 43 L285 50 L308 58 L305 68 L275 68 C270 56 238 56 233 68 L125 68 C120 56 88 56 83 68 Z" fill="url(#gtGrad-${car.id})" />
        <!-- Cockpit Glass & Reflection -->
        <path d="M112 36 L172 35 L218 44 L102 44 Z" fill="#020617" opacity="0.9" />
        <path d="M118 37 L155 37 L155 43 L108 43 Z" fill="#00f0ff" opacity="0.4" />
        <path d="M160 37 L170 37 L210 43 L160 43 Z" fill="#00f0ff" opacity="0.3" />
        <!-- Aero Side Skirt & Headlight Beam -->
        <path d="M298 56 L306 58 L296 61 Z" fill="#ffffff" opacity="0.9" />
        <line x1="85" y1="64" x2="230" y2="64" stroke="#000" stroke-width="2.5" opacity="0.5" />
        <!-- Rear Tuner Wheel -->
        <circle cx="104" cy="68" r="17" fill="url(#tunerRim)" stroke="#475569" stroke-width="2" />
        <circle cx="104" cy="68" r="6" fill="#f8fafc" />
        <!-- Front Tuner Wheel -->
        <circle cx="254" cy="68" r="17" fill="url(#tunerRim)" stroke="#475569" stroke-width="2" />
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
  const totalPurchase = displayedCars.reduce((acc, car) => acc + car.purchasePrice, 0);
  const totalMin = displayedCars.reduce((acc, car) => acc + car.minResale, 0);
  const totalMax = displayedCars.reduce((acc, car) => acc + car.maxResale, 0);
  const totalAvg = displayedCars.reduce((acc, car) => acc + ((car.minResale + car.maxResale) / 2), 0);
  const total3Yr = displayedCars.reduce((acc, car) => acc + car.proj3Yr, 0);
  const total5Yr = displayedCars.reduce((acc, car) => acc + car.proj5Yr, 0);

  const minRoi = getRoiPercent(totalPurchase, totalMin);
  const maxRoi = getRoiPercent(totalPurchase, totalMax);
  const avgRoi = getRoiPercent(totalPurchase, totalAvg);
  const netGain = totalAvg - totalPurchase;

  // DOM Updates
  document.getElementById("kpiCount").innerHTML = `${count} <span class="kpi-subtext">Models</span>`;
  document.getElementById("kpiPurchaseCost").textContent = formatPrice(totalPurchase);
  document.getElementById("kpiMinResale").textContent = formatPrice(totalMin);
  document.getElementById("kpiMaxResale").textContent = formatPrice(totalMax);
  document.getElementById("kpiAvgResale").textContent = formatPrice(totalAvg);

  document.getElementById("kpiMinRoi").textContent = `+${minRoi}% Floor Gain`;
  document.getElementById("kpiMaxRoi").textContent = `+${maxRoi}% Peak Gain`;
  document.getElementById("kpiAvgRoi").innerHTML = `
    <i class="fa-solid fa-chart-line-up"></i> Net Gain: +${formatPrice(netGain)} (+${avgRoi}%)
  `;

  // Milestone updates
  document.getElementById("milestoneCost").textContent = formatPrice(totalPurchase);
  document.getElementById("milestoneCurrent").textContent = formatPrice(totalAvg);
  document.getElementById("milestone3Yr").textContent = formatPrice(total3Yr);
  document.getElementById("milestone5Yr").textContent = formatPrice(total5Yr);

  document.getElementById("displayedCount").textContent = count;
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
    const avgResale = (car.minResale + car.maxResale) / 2;
    const roi = getRoiPercent(car.purchasePrice, avgResale);
    const tagClass = getCategoryTagClass(car.category);
    const svgCode = getCarSvg(car);

    html += `
      <article class="diecast-card" data-id="${car.id}" onclick="openCarModal('${car.id}')" tabindex="0" role="button" aria-label="Inspect ${car.name}">
        <!-- Top Blister Hang Card Art -->
        <div class="card-header-art">
          ${car.isCustom ? `
            <button class="btn-card-remove" title="Remove custom casting from vault" onclick="removeCustomCar(event, '${car.id}')">
              <i class="fa-solid fa-trash-can"></i>
            </button>
          ` : ''}
          <div class="card-hang-slot"></div>
          <div class="card-series-bar">
            <span class="series-badge">${car.series}</span>
            <span class="category-tag-badge ${tagClass}">${car.category.toUpperCase()}</span>
          </div>
        </div>

        <!-- Thermoformed Blister Chamber -->
        <div class="blister-chamber">
          <div class="hologram-stamp">
            <i class="fa-solid fa-certificate"></i> HW MINT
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
                <i class="fa-solid fa-industry"></i> ${car.brand} &bull; ${car.color}
              </div>
            </div>
            <span class="casting-year-tag">${car.year}</span>
          </div>

          <!-- Valuation Box -->
          <div class="card-pricing-panel">
            <div class="price-range-header">
              <span>Estimated Resale</span>
              <span>Baseline: ${formatPrice(car.purchasePrice)}</span>
            </div>

            <div class="resale-numbers-row">
              <div class="resale-range-val">
                ${formatPrice(car.minResale)} - ${formatPrice(car.maxResale)}
              </div>
              <div class="roi-badge" title="Appreciation ROI vs retail purchase">
                <i class="fa-solid fa-arrow-trend-up"></i> +${roi}%
              </div>
            </div>

            <!-- Projection Indicator Bar -->
            <div class="projection-progress-bar" title="Projected growth trajectory">
              <div class="projection-fill" style="width: ${Math.min(100, Math.max(25, roi / 10))}%"></div>
            </div>
          </div>

          <!-- Card Footer Details -->
          <div class="card-footer-stats">
            <div class="proj-stat" title="5-Year Horizon Projection">
              <i class="fa-solid fa-crystal-ball text-gold"></i>
              <span>5-Yr: <strong>${formatPrice(car.proj5Yr)}</strong></span>
            </div>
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
    const avgResale = (car.minResale + car.maxResale) / 2;
    const netGain = avgResale - car.purchasePrice;
    const roi = getRoiPercent(car.purchasePrice, avgResale);
    const tagClass = getCategoryTagClass(car.category);

    html += `
      <tr>
        <td>
          <div class="table-car-cell">
            <div class="table-mini-badge"><i class="fa-solid fa-car-side"></i></div>
            <div>
              <div class="table-car-name">${car.name}</div>
              <div class="table-car-year">${car.year} &bull; ${car.cardType}</div>
            </div>
          </div>
        </td>
        <td><strong>${car.brand}</strong></td>
        <td><span class="category-tag-badge ${tagClass}">${car.series}</span></td>
        <td><span class="badge-tag">${car.condition.split(' ')[0]}</span></td>
        <td class="table-num">${formatPrice(car.purchasePrice)}</td>
        <td class="table-num text-cyan">${formatPrice(car.minResale)}</td>
        <td class="table-num text-flame">${formatPrice(car.maxResale)}</td>
        <td class="table-num text-green">+${formatPrice(netGain)} (+${roi}%)</td>
        <td class="table-num text-gold">${formatPrice(car.proj3Yr)}</td>
        <td class="table-num text-green">${formatPrice(car.proj5Yr)}</td>
        <td>
          <button class="btn-table-inspect" onclick="openCarModal('${car.id}')">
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
      return sorted.sort((a, b) => b.maxResale - a.maxResale);
    case "minResale-desc":
      return sorted.sort((a, b) => b.minResale - a.minResale);
    case "minResale-asc":
      return sorted.sort((a, b) => a.minResale - b.minResale);
    case "roi-desc":
      return sorted.sort((a, b) => {
        const roiA = ((a.minResale + a.maxResale) / 2) / a.purchasePrice;
        const roiB = ((b.minResale + b.maxResale) / 2) / b.purchasePrice;
        return roiB - roiA;
      });
    case "proj5Yr-desc":
      return sorted.sort((a, b) => b.proj5Yr - a.proj5Yr);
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
      car.series.toLowerCase().includes(query) ||
      car.color.toLowerCase().includes(query) ||
      car.year.toString().includes(query);

    return matchesCategory && matchesSearch;
  });

  const sorted = sortCollection(filtered, currentSort);

  // Render Views
  renderCarCards(sorted);
  renderCarTable(sorted);
  updateLiveMetrics(sorted);
  updateChart(sorted);
}

// Chart.js Appreciation Trajectory Visualizer
function initChart() {
  const ctx = document.getElementById("appreciationChart");
  if (!ctx) return;

  // Destroy previous if exists
  if (appreciationChartInstance) {
    appreciationChartInstance.destroy();
  }

  const allCars = getAllCars();
  const rate = CURRENCIES[currentCurrency].rate;
  const symbol = CURRENCIES[currentCurrency].symbol;

  if (currentChartView === "portfolio") {
    // Overall Portfolio Curve
    const totalCost = allCars.reduce((a, c) => a + c.purchasePrice, 0) * rate;
    const totalMin = allCars.reduce((a, c) => a + c.minResale, 0) * rate;
    const totalMax = allCars.reduce((a, c) => a + c.maxResale, 0) * rate;
    const totalAvg = (totalMin + totalMax) / 2;
    const total3Yr = allCars.reduce((a, c) => a + c.proj3Yr, 0) * rate;
    const total5Yr = allCars.reduce((a, c) => a + c.proj5Yr, 0) * rate;

    appreciationChartInstance = new Chart(ctx, {
      type: "line",
      data: {
        labels: [
          "Purchase Baseline", 
          "Current Floor (Min)", 
          "Current Median", 
          "Current Peak (Max)", 
          "3-Year Forecast (2027)", 
          "5-Year Forecast (2029)"
        ],
        datasets: [
          {
            label: `Portfolio Valuation (${currentCurrency})`,
            data: [totalCost, totalMin, totalAvg, totalMax, total3Yr, total5Yr],
            borderColor: "#ff2800",
            backgroundColor: (context) => {
              const chart = context.chart;
              const { ctx, chartArea } = chart;
              if (!chartArea) return null;
              const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
              gradient.addColorStop(0, "rgba(255, 40, 0, 0.45)");
              gradient.addColorStop(0.5, "rgba(255, 183, 3, 0.2)");
              gradient.addColorStop(1, "rgba(0, 240, 255, 0.02)");
              return gradient;
            },
            fill: true,
            tension: 0.38,
            pointBackgroundColor: ["#94a3b8", "#00f0ff", "#ffb703", "#ff2800", "#ffd000", "#10b981"],
            pointBorderColor: "#ffffff",
            pointBorderWidth: 2,
            pointRadius: 6,
            pointHoverRadius: 9
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "rgba(10, 13, 20, 0.95)",
            titleColor: "#f8fafc",
            bodyColor: "#f8fafc",
            borderColor: "rgba(255, 183, 3, 0.4)",
            borderWidth: 1,
            padding: 12,
            callbacks: {
              label: function (context) {
                const val = context.parsed.y;
                return ` Estimated Value: ${symbol}${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { color: "rgba(255, 255, 255, 0.05)" },
            ticks: { color: "#94a3b8", font: { family: "'Outfit', sans-serif", weight: '500' } }
          },
          y: {
            grid: { color: "rgba(255, 255, 255, 0.05)" },
            ticks: {
              color: "#94a3b8",
              font: { family: "'Space Grotesk', monospace" },
              callback: function (val) {
                return `${symbol}${val.toLocaleString()}`;
              }
            }
          }
        }
      }
    });

  } else if (currentChartView === "topPerformers") {
    // Top 8 Performing Castings Comparison
    const topCars = [...allCars]
      .sort((a, b) => b.maxResale - a.maxResale)
      .slice(0, 8);

    const labels = topCars.map(c => c.name);
    const purchaseData = topCars.map(c => c.purchasePrice * rate);
    const minResaleData = topCars.map(c => c.minResale * rate);
    const maxResaleData = topCars.map(c => c.maxResale * rate);
    const proj5Data = topCars.map(c => c.proj5Yr * rate);

    appreciationChartInstance = new Chart(ctx, {
      type: "bar",
      data: {
        labels: labels,
        datasets: [
          {
            label: "Purchase Cost",
            data: purchaseData,
            backgroundColor: "rgba(148, 163, 184, 0.4)",
            borderRadius: 4
          },
          {
            label: "Min Resale",
            data: minResaleData,
            backgroundColor: "rgba(0, 240, 255, 0.65)",
            borderRadius: 4
          },
          {
            label: "Max Resale",
            data: maxResaleData,
            backgroundColor: "rgba(255, 40, 0, 0.75)",
            borderRadius: 4
          },
          {
            label: "5-Yr Projection",
            data: proj5Data,
            backgroundColor: "rgba(255, 183, 3, 0.85)",
            borderRadius: 4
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
            labels: { color: "#cbd5e1", font: { family: "'Outfit', sans-serif" } }
          },
          tooltip: {
            backgroundColor: "rgba(10, 13, 20, 0.95)",
            borderColor: "rgba(255, 255, 255, 0.2)",
            borderWidth: 1,
            callbacks: {
              label: function (context) {
                return ` ${context.dataset.label}: ${symbol}${context.parsed.y.toFixed(2)}`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { color: "rgba(255, 255, 255, 0.05)" },
            ticks: { 
              color: "#94a3b8", 
              font: { size: 10 },
              maxRotation: 30,
              minRotation: 20
            }
          },
          y: {
            grid: { color: "rgba(255, 255, 255, 0.05)" },
            ticks: {
              color: "#94a3b8",
              font: { family: "'Space Grotesk', monospace" },
              callback: val => `${symbol}${val}`
            }
          }
        }
      }
    });

  } else if (currentChartView === "categories") {
    // Value Spread by Category
    const categoryTotals = {};
    allCars.forEach(c => {
      const avg = (c.minResale + c.maxResale) / 2 * rate;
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
            "#00f0ff",
            "#a855f7",
            "#ff5500",
            "#ffb703",
            "#10b981",
            "#f43f5e"
          ],
          borderColor: "#111622",
          borderWidth: 3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: "right",
            labels: { color: "#cbd5e1", font: { family: "'Outfit', sans-serif" } }
          },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                return ` ${ctx.label}: ${symbol}${ctx.parsed.toFixed(2)}`;
              }
            }
          }
        }
      }
    });
  }
}

function updateChart() {
  initChart();
}

// Modal Inspection Handler
window.openCarModal = function (carId) {
  const car = getAllCars().find(c => c.id === carId);
  if (!car) return;

  const modal = document.getElementById("carModal");
  const modalContent = document.getElementById("modalContent");
  const avgResale = (car.minResale + car.maxResale) / 2;
  const netGain = avgResale - car.purchasePrice;
  const roi = getRoiPercent(car.purchasePrice, avgResale);
  const tagClass = getCategoryTagClass(car.category);
  const carSvg = getCarSvg(car, true);

  modalContent.innerHTML = `
    <div class="modal-grid">
      <!-- Left Chamber -->
      <div class="modal-chamber-stage">
        ${carSvg}
        <div class="modal-condition-tag">
          <i class="fa-solid fa-seal-check"></i> ${car.condition}
        </div>
      </div>

      <!-- Right Specification Details -->
      <div class="modal-info-panel">
        <div class="modal-meta-header">
          <span class="category-tag-badge ${tagClass}">${car.series}</span>
          <h2 class="modal-model-title">${car.name}</h2>
          <div class="modal-series-sub">
            ${car.brand} &bull; Model Year ${car.year} &bull; Packaging: ${car.cardType}
          </div>
        </div>

        <!-- Live Valuation Metric Box -->
        <div class="modal-resale-box">
          <div class="modal-stat-row">
            <span class="modal-stat-label">Retail Baseline Cost:</span>
            <span class="modal-stat-val">${formatPrice(car.purchasePrice)}</span>
          </div>
          <div class="modal-stat-row">
            <span class="modal-stat-label">Estimated Resale Floor (Min):</span>
            <span class="modal-stat-val text-cyan">${formatPrice(car.minResale)}</span>
          </div>
          <div class="modal-stat-row">
            <span class="modal-stat-label">Estimated Resale Ceiling (Max):</span>
            <span class="modal-stat-val text-flame">${formatPrice(car.maxResale)}</span>
          </div>
          <div class="modal-stat-row">
            <span class="modal-stat-label">Estimated Median Value:</span>
            <span class="modal-stat-val text-gold">${formatPrice(avgResale)}</span>
          </div>
          <div class="modal-stat-row">
            <span class="modal-stat-label">Unrealized Profit Margin:</span>
            <span class="modal-stat-val text-green">+${formatPrice(netGain)} (+${roi}%)</span>
          </div>
        </div>

        <!-- Future Projections -->
        <div class="modal-projections-table">
          <div class="proj-card">
            <div class="proj-title">3-Year Trajectory</div>
            <div class="proj-val text-gold">${formatPrice(car.proj3Yr)}</div>
            <span style="font-size: 0.72rem; color: #10b981;">+${getRoiPercent(car.purchasePrice, car.proj3Yr)}% ROI</span>
          </div>
          <div class="proj-card">
            <div class="proj-title">5-Year Trajectory</div>
            <div class="proj-val text-green">${formatPrice(car.proj5Yr)}</div>
            <span style="font-size: 0.72rem; color: #10b981;">+${getRoiPercent(car.purchasePrice, car.proj5Yr)}% ROI</span>
          </div>
        </div>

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
  const totalPurchase = allCars.reduce((a, c) => a + c.purchasePrice, 0);
  const totalMin = allCars.reduce((a, c) => a + c.minResale, 0);
  const totalMax = allCars.reduce((a, c) => a + c.maxResale, 0);
  const totalAvg = (totalMin + totalMax) / 2;

  const exportPayload = {
    exportedAt: new Date().toISOString(),
    portfolioSummary: {
      totalModels: allCars.length,
      baselineInvestmentUSD: totalPurchase,
      estimatedMinResaleUSD: totalMin,
      estimatedMaxResaleUSD: totalMax,
      estimatedMedianResaleUSD: totalAvg,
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

  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    clearBtn.style.display = searchQuery ? "block" : "none";
    processCollection();
  });

  clearBtn.addEventListener("click", () => {
    searchInput.value = "";
    searchQuery = "";
    clearBtn.style.display = "none";
    processCollection();
  });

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

  // Global ESC Key Close
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeModal();
      closeAddCarModal();
      closeAuthModal();
    }
  });

  // Export Portfolio Data
  const exportBtn = document.getElementById("exportPortfolioBtn");
  if (exportBtn) {
    exportBtn.addEventListener("click", exportVaultData);
  }

  // Initialize
  initAuthEngine();
  processCollection();
  initChart();
});

