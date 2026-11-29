'use strict';

// Explicit casts are required: PostgreSQL otherwise infers incompatible
// varchar/text parameter types when the same parameter is used in LOWER().
const INSERT_USER_SQL = `INSERT INTO users (username, username_lower, email, password_hash, google_sub, display_name, avatar_url, role, coins, preferred_lang, country)
       VALUES ($1::text, LOWER($1::text), LOWER($2::text), $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`;

function usernameAssignments(index) {
  return [`username = $${index}::text`, `username_lower = LOWER($${index}::text)`];
}

module.exports = { INSERT_USER_SQL, usernameAssignments };
