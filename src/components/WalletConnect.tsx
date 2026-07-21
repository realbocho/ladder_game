"use client";

import { TonConnectButton, useTonAddress } from "@tonconnect/ui-react";
import { useEffect, useRef } from "react";
import { api } from "@/lib/apiClient";

export default function WalletConnect({ onConnected }: { onConnected?: (address: string) => void }) {
  const address = useTonAddress();
  const reported = useRef<string | null>(null);

  useEffect(() => {
    if (address && reported.current !== address) {
      reported.current = address;
      api
        .connectWallet(address)
        .then(() => onConnected?.(address))
        .catch((e) => console.error("wallet connect sync failed", e));
    }
  }, [address, onConnected]);

  return (
    <div className="card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <div>
        <div style={{ fontWeight: 600 }}>TON Wallet</div>
        <div style={{ fontSize: 12, color: "var(--muted)" }}>
          {address ? `${address.slice(0, 6)}...${address.slice(-4)}` : "Not connected"}
        </div>
      </div>
      <TonConnectButton />
    </div>
  );
}
