"use client";
import { createContext, useContext, useState, useEffect } from "react";
import { useCurrentUser } from "@/hooks/useCurrentUser";

const LocationContext = createContext(null);

/** Locations the signed-in user is limited to, or null when unrestricted. */
function userAllowed(user) {
  if (Array.isArray(user?.properties) && user.properties.length) return user.properties;
  if (user?.property) return [user.property];
  return null;
}

export function LocationProvider({ children }) {
  const [location, setLocationState] = useState("All Locations");
  const { user } = useCurrentUser();
  const allowed = userAllowed(user);
  const allowedKey = allowed ? allowed.join("|") : "";

  // One allowed location locks the dropdown to it. Several allowed
  // locations leave the dropdown open, but only over those locations
  // ("All Locations" then means "all of mine"). This is a convenience:
  // the real enforcement is server-side (lib/session.js
  // resolveAllowedProperties), so bypassing it exposes nothing.
  useEffect(() => {
    if (allowed && allowed.length === 1) setLocationState(allowed[0]); // eslint-disable-line react-hooks/set-state-in-effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowedKey]);

  function setLocation(value) {
    if (allowed && allowed.length === 1) return; // locked
    if (allowed && value !== "All Locations" && !allowed.includes(value)) return;
    setLocationState(value);
  }

  return (
    <LocationContext.Provider value={{ location, setLocation, isLocationLocked: Boolean(allowed && allowed.length === 1), allowedLocations: allowed }}>
      {children}
    </LocationContext.Provider>
  );
}

export function useLocationFilter() {
  const ctx = useContext(LocationContext);
  if (!ctx) {
    throw new Error("useLocationFilter must be used within a LocationProvider");
  }
  return ctx;
}
