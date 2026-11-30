// The credentials table restricts null expiry to the permitted Reader and personal grant shapes
export function credentialIsCurrentSql(nowSql: string, checkWallClock = false) {
  return `(c.expires_at IS NULL OR (
    julianday(c.expires_at) > julianday(${nowSql})
    ${checkWallClock ? "AND julianday(c.expires_at) > julianday('now')" : ""}
  ))`;
}

export function personalCredentialIsCurrentSql(nowSql: string, checkWallClock = false) {
  return `(p.expires_at IS NULL OR (
    julianday(p.expires_at) > julianday(${nowSql})
    ${checkWallClock ? "AND julianday(p.expires_at) > julianday('now')" : ""}
  ))`;
}
