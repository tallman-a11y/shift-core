'use strict';

// src/storage.ts
function ownsStoragePath(ownerId, path) {
  if (!ownerId || typeof path !== "string" || !path) return false;
  if (path.startsWith("/") || path.includes("\\")) return false;
  const parts = path.split("/");
  if (parts[0] !== ownerId || parts.length < 2) return false;
  return !parts.some((p) => p === ".." || p === "." || p === "");
}
var ForeignPathError = class extends Error {
  constructor() {
    super("That file does not belong to this account.");
    this.name = "ForeignPathError";
  }
};
function assertOwnedPath(ownerId, path) {
  if (!ownsStoragePath(ownerId, path)) throw new ForeignPathError();
  return path;
}
function ownsAllStoragePaths(ownerId, paths) {
  return paths.every((p) => p == null || ownsStoragePath(ownerId, p));
}

exports.ForeignPathError = ForeignPathError;
exports.assertOwnedPath = assertOwnedPath;
exports.ownsAllStoragePaths = ownsAllStoragePaths;
exports.ownsStoragePath = ownsStoragePath;
