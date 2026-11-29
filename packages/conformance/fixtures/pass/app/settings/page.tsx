"use client";
import LegalLinks from "../../components/LegalLinks";
import SignOutButton from "@/components/SignOutButton";
export default function Settings() {
  const del = () => fetch("/api/account/delete", { method: "POST" });
  return (<main><button onClick={del}>Delete account</button><SignOutButton /><LegalLinks /></main>);
}
