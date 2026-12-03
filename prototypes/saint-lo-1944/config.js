// PROTOTYPE - NOT FOR PRODUCTION
// Question: Macht es Spaß, Truppen in Echtzeit über ein echtes Wegenetz zu verteilen, wenn die Gefechte realistisch-autonom ablaufen?
// Date: 2026-11-25
// Every tuning value lives here, each with value, min, max and step. The game reads them live
// through tune.<name> (index.html); the tweak panel, an add-on, writes them back here.
window.CONFIG = {
  seed: 1, // every gameplay random call reads rng(), seeded from this (or ?seed= in the address)
  volume: { value: 0.5, min: 0, max: 1, step: 0.05 },

  // ---- Nachschub (supply) ----
  supply_base: { value: 2.0, min: 0, max: 6, step: 0.1 },          // points per second from the HQ alone
  supply_per_node: { value: 0.55, min: 0, max: 3, step: 0.05 },    // extra points/s per node connected to the HQ
  supply_start: { value: 120, min: 0, max: 600, step: 10 },        // points at the start
  cost_rifle: { value: 60, min: 10, max: 300, step: 5 },
  cost_mg: { value: 80, min: 10, max: 300, step: 5 },
  cost_tank: { value: 220, min: 50, max: 800, step: 10 },
  cost_mortar: { value: 90, min: 10, max: 400, step: 5 },
  cost_rhino: { value: 260, min: 50, max: 800, step: 10 },
  cost_td: { value: 200, min: 50, max: 800, step: 10 },          // M10 / StuG III
  cost_at: { value: 110, min: 20, max: 400, step: 5 },           // Pak 40
  mortar_range: { value: 1300, min: 300, max: 2500, step: 50 },  // m
  ai_supply_mult: { value: 0.85, min: 0.3, max: 2, step: 0.05 },   // German supply relative to US (Jabo interdiction)

  // ---- Bewegung (movement, m/s) ----
  march_inf: { value: 18, min: 2, max: 40, step: 1 },              // compressed road march far from the enemy
  march_tank: { value: 22, min: 2, max: 50, step: 1 },
  combat_inf: { value: 4.2, min: 0.5, max: 6, step: 0.1 },         // real speed near the enemy
  combat_tank: { value: 6.5, min: 1, max: 10, step: 0.1 },
  combat_zone: { value: 260, min: 100, max: 900, step: 10 },       // m: inside this range of an enemy, units slow to real speed

  // ---- Gefecht (combat) ----
  rifle_range: { value: 320, min: 100, max: 600, step: 10 },       // m
  mg_range: { value: 600, min: 200, max: 1000, step: 10 },         // m
  tank_range: { value: 900, min: 300, max: 1500, step: 10 },       // m
  at_close_range: { value: 110, min: 30, max: 200, step: 5 },      // m: bazooka / Panzerfaust
  hit_rifle: { value: 0.034, min: 0.001, max: 0.1, step: 0.001 },  // chance per man per volley to drop a man in the open at 100 m
  hit_mg: { value: 0.16, min: 0.01, max: 0.4, step: 0.005 },       // per burst
  supp_mg: { value: 0.16, min: 0, max: 0.6, step: 0.01 },          // suppression per MG burst
  supp_rifle: { value: 0.012, min: 0, max: 0.1, step: 0.001 },     // per man firing
  supp_recover: { value: 0.07, min: 0.01, max: 0.3, step: 0.01 },  // per second when not shot at
  cover_hedge: { value: 0.35, min: 0.05, max: 1, step: 0.05 },     // hit multiplier behind a hedge bank
  cover_building: { value: 0.25, min: 0.05, max: 1, step: 0.05 },
  moving_penalty: { value: 1.35, min: 1, max: 3, step: 0.05 },     // hit multiplier on troops moving in the open
  out_of_supply: { value: 0.55, min: 0.1, max: 1, step: 0.05 },    // fire multiplier when cut off from the HQ
  dominance_nodes: { value: 6, min: 4, max: 8, step: 1 },          // nodes to hold for a win on points
  dominance_time: { value: 120, min: 30, max: 600, step: 10 },     // s they must be held
  capture_time: { value: 10, min: 3, max: 60, step: 1 },           // s for a full squad to take a node

  // ---- Feuerunterstützung (fire support) ----
  arty_cooldown: { value: 55, min: 10, max: 180, step: 5 },        // s
  arty_delay: { value: 5, min: 1, max: 15, step: 0.5 },            // s from call to first shell
  arty_shells: { value: 10, min: 2, max: 30, step: 1 },
  arty_radius: { value: 55, min: 10, max: 150, step: 5 },          // m spread
  smoke_cooldown: { value: 40, min: 10, max: 120, step: 5 },
  smoke_time: { value: 28, min: 5, max: 90, step: 1 },             // s a smoke screen lasts
  air_cooldown: { value: 120, min: 20, max: 400, step: 5 },        // s between P-47 strikes

  // ---- Computergegner ----
  ai_think: { value: 3, min: 0.5, max: 15, step: 0.5 },          // s between decisions
  ai_attack_ratio: { value: 1.05, min: 0.6, max: 3, step: 0.05 },  // strength it wants before attacking
  ai_first_attack: { value: 60, min: 0, max: 600, step: 10 },     // s before the first counterattack
  ai_tank_time: { value: 240, min: 0, max: 900, step: 10 },        // s before the first Panzer IV arrives

  // ---- Darstellung ----
  unit_scale: { value: 2.6, min: 1, max: 4, step: 0.1 },           // figures drawn larger than life so they read from above
  time_scale: { value: 1, min: 0.25, max: 3, step: 0.25 },         // game speed
};
