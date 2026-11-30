"use client";

import React, { useState, useEffect, useCallback } from "react";
import { toBn } from "@/lib/format";

interface PartyLedgerTabsProps {
  stockCount: number;
  financialCount: number;
  stockSection: React.ReactNode;
  financialSection: React.ReactNode;
}

export function PartyLedgerTabs({
  stockCount,
  financialCount,
  stockSection,
  financialSection,
}: PartyLedgerTabsProps) {
  const [activeTab, setActiveTab] = useState<"stock" | "financial">("stock");
  const [printBoth, setPrintBoth] = useState(false);

  // Sync with URL hash if loaded with #financial or #stock
  useEffect(() => {
    if (typeof window !== "undefined") {
      if (window.location.hash === "#financial") {
        setActiveTab("financial");
      } else if (window.location.hash === "#stock") {
        setActiveTab("stock");
      }
    }
  }, []);

  // Reset printBoth after printing
  useEffect(() => {
    const handleAfterPrint = () => {
      setPrintBoth(false);
    };
    window.addEventListener("afterprint", handleAfterPrint);
    return () => {
      window.removeEventListener("afterprint", handleAfterPrint);
    };
  }, []);

  const triggerPrintCurrent = useCallback(() => {
    setPrintBoth(false);
    setTimeout(() => {
      window.print();
    }, 60);
  }, []);

  const triggerPrintBoth = useCallback(() => {
    setPrintBoth(true);
    // Allow React state & DOM classes to update before invoking native print
    setTimeout(() => {
      window.print();
      // Safety reset in case afterprint doesn't fire
      setTimeout(() => {
        setPrintBoth(false);
      }, 1500);
    }, 120);
  }, []);

  // Listen for custom print events from top action bar
  useEffect(() => {
    const onPrintBothEvent = () => {
      triggerPrintBoth();
    };
    const onPrintCurrentEvent = () => {
      triggerPrintCurrent();
    };

    window.addEventListener("party-ledger:print-both", onPrintBothEvent);
    window.addEventListener("party-ledger:print-current", onPrintCurrentEvent);

    return () => {
      window.removeEventListener("party-ledger:print-both", onPrintBothEvent);
      window.removeEventListener("party-ledger:print-current", onPrintCurrentEvent);
    };
  }, [triggerPrintBoth, triggerPrintCurrent]);

  function handleTabSelect(tab: "stock" | "financial") {
    setActiveTab(tab);
    setPrintBoth(false);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#${tab}`);
    }
  }

  return (
    <div className="space-y-6">
      {/* Tab Navigation & Print Toolbar */}
      <div className="no-print rounded-2xl border border-rule bg-white p-2.5 sm:p-3 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          {/* Left: Interactive Tab Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Tab 1: ধান প্রাপ্তি ও স্টক খতিয়ান */}
            <button
              type="button"
              onClick={() => handleTabSelect("stock")}
              className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition cursor-pointer select-none ${
                activeTab === "stock"
                  ? "bg-emerald-700 text-white shadow-xs ring-2 ring-emerald-600/30 ring-offset-1"
                  : "bg-slate-100 text-ink-700 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200"
              }`}
            >
              <span className="text-base leading-none">🌾</span>
              <span>১. ধান প্রাপ্তি ও স্টক খতিয়ান</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-black ${
                  activeTab === "stock"
                    ? "bg-emerald-950/60 text-emerald-100"
                    : "bg-slate-200 text-ink-700"
                }`}
              >
                {toBn(stockCount)} টি
              </span>
            </button>

            {/* Tab 2: আর্থিক লেনদেন ও বিল পরিশোধ */}
            <button
              type="button"
              onClick={() => handleTabSelect("financial")}
              className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition cursor-pointer select-none ${
                activeTab === "financial"
                  ? "bg-blue-700 text-white shadow-xs ring-2 ring-blue-600/30 ring-offset-1"
                  : "bg-slate-100 text-ink-700 hover:bg-blue-50 hover:text-blue-800 border border-slate-200"
              }`}
            >
              <span className="text-base leading-none">💰</span>
              <span>২. আর্থিক লেনদেন ও বিল পরিশোধ</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-black ${
                  activeTab === "financial"
                    ? "bg-blue-950/60 text-blue-100"
                    : "bg-slate-200 text-ink-700"
                }`}
              >
                {toBn(financialCount)} টি
              </span>
            </button>
          </div>

          {/* Right: Print Actions */}
          <div className="flex flex-wrap items-center gap-2 border-t border-rule sm:border-t-0 pt-2 sm:pt-0">
            <button
              type="button"
              onClick={triggerPrintCurrent}
              className="btn-outline flex items-center gap-1.5 text-xs py-2 px-3 font-semibold text-slate-700 hover:text-brand-700 hover:border-brand-500 transition cursor-pointer"
              title="বর্তমানে যে খতিয়ানটি নির্বাচিত আছে শুধু সেটি প্রিন্ট করুন"
            >
              <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4 text-ink-600" fill="none" stroke="currentColor" strokeWidth={2}>
                <path d="M6 9V2h12v7" />
                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                <path d="M6 14h12v8H6z" />
              </svg>
              <span>প্রিন্ট ({activeTab === "stock" ? "স্টক খতিয়ান" : "আর্থিক খতিয়ান"})</span>
            </button>

            <button
              type="button"
              onClick={triggerPrintBoth}
              className="flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-black text-white text-xs py-2 px-3 font-bold shadow-xs transition cursor-pointer"
              title="ধান স্টক ও আর্থিক হিসাব উভয় খতিয়ান একসাথে প্রিন্ট করুন"
            >
              <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
              </svg>
              <span>সব একসাথে প্রিন্ট (Print Both)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tab Contents */}
      <div className="space-y-6">
        {/* SECTION 1: ধান ও স্টক খতিয়ান */}
        <div
          id="stock-ledger-tab-content"
          className={
            activeTab === "stock"
              ? "block"
              : printBoth
              ? "hidden print:block"
              : "hidden print:hidden"
          }
        >
          {stockSection}
        </div>

        {/* SECTION 2: আর্থিক লেনদেন ও বকেয়া খতিয়ান */}
        <div
          id="financial-ledger-tab-content"
          className={
            activeTab === "financial"
              ? "block"
              : printBoth
              ? "hidden print:block print:mt-8 print:break-before-auto"
              : "hidden print:hidden"
          }
        >
          {financialSection}
        </div>
      </div>
    </div>
  );
}
