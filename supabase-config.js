// ==============================================================================
// HOT WHEELS DIECAST VAULT - SUPABASE CLOUD CONFIGURATION & CLIENT
// ==============================================================================

// Default Supabase project configuration.
// You can replace these with your project values from: https://supabase.com/dashboard/project/_/settings/api
// OR save them directly in the browser via the Vault Settings UI without editing code.
const DEFAULT_SUPABASE_URL = "";
const DEFAULT_SUPABASE_ANON_KEY = "";

class SupabaseVaultManager {
  constructor() {
    this.client = null;
    this.initClient();
  }

  // Retrieve active credentials (localStorage override > default constants)
  getConfig() {
    try {
      const saved = localStorage.getItem("hotwheels_supabase_config");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.url && parsed.anonKey) {
          return { url: parsed.url.trim(), anonKey: parsed.anonKey.trim() };
        }
      }
    } catch (e) {
      console.warn("Could not read saved Supabase config from localStorage", e);
    }

    return {
      url: DEFAULT_SUPABASE_URL.trim(),
      anonKey: DEFAULT_SUPABASE_ANON_KEY.trim()
    };
  }

  isConfigured() {
    const config = this.getConfig();
    return Boolean(config.url && config.anonKey && config.url.startsWith("https://") && config.anonKey.length > 20);
  }

  initClient() {
    const config = this.getConfig();
    if (this.isConfigured() && window.supabase && typeof window.supabase.createClient === "function") {
      try {
        this.client = window.supabase.createClient(config.url, config.anonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
          }
        });
        console.log("🏎️ Supabase Cloud Client Initialized successfully!");
      } catch (err) {
        console.error("Failed to initialize Supabase client:", err);
        this.client = null;
      }
    } else {
      this.client = null;
    }
  }

  getClient() {
    if (!this.client && this.isConfigured()) {
      this.initClient();
    }
    return this.client;
  }

  saveConfig(url, anonKey) {
    if (!url || !anonKey) throw new Error("Both Supabase URL and Anon Public Key are required.");
    const cleanUrl = url.trim();
    const cleanKey = anonKey.trim();

    if (!cleanUrl.startsWith("https://")) {
      throw new Error("Supabase URL must start with https://");
    }

    localStorage.setItem("hotwheels_supabase_config", JSON.stringify({ url: cleanUrl, anonKey: cleanKey }));
    this.initClient();
    return true;
  }

  clearConfig() {
    localStorage.removeItem("hotwheels_supabase_config");
    this.client = null;
  }
}

// Global Singleton
window.supabaseVault = new SupabaseVaultManager();
