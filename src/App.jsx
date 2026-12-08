import { useEffect, useMemo, useRef, useState } from "react";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

const days = [
  "senin",
  "selasa",
  "rabu",
  "kamis",
  "jumat",
  "sabtu",
  "minggu",
];

const weekdays = ["senin", "selasa", "rabu", "kamis", "jumat"];
const weekendDays = ["sabtu", "minggu"];

const PAYMENT_SOURCES = [
  {
    id: "Cash",
    label: "Cash",
    badgeClass: "border-green-500/60 bg-green-950/50 text-green-300",
    activeClass: "border-green-400 bg-green-500/20 text-green-300 shadow-[0_0_8px_rgba(34,197,94,0.3)]",
    dotClass: "bg-green-400",
  },
  {
    id: "ShopeePay",
    label: "ShopeePay",
    badgeClass: "border-orange-500/60 bg-orange-950/50 text-orange-300",
    activeClass: "border-orange-400 bg-orange-500/20 text-orange-300 shadow-[0_0_8px_rgba(249,115,22,0.3)]",
    dotClass: "bg-orange-400",
  },
  {
    id: "SeaBank",
    label: "SeaBank",
    badgeClass: "border-amber-400/60 bg-amber-950/50 text-amber-300",
    activeClass: "border-amber-400 bg-amber-500/20 text-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.3)]",
    dotClass: "bg-amber-400",
  },
  {
    id: "BNI",
    label: "BNI",
    badgeClass: "border-cyan-400/60 bg-cyan-950/50 text-cyan-300",
    activeClass: "border-cyan-400 bg-cyan-500/20 text-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.3)]",
    dotClass: "bg-cyan-400",
  },
];

function getSourceMeta(sourceId) {
  return (
    PAYMENT_SOURCES.find((s) => s.id === sourceId) || PAYMENT_SOURCES[0]
  );
}

function createEmptyWeekMap(defaultValueFactory) {
  const obj = {};
  days.forEach((day) => {
    obj[day] =
      typeof defaultValueFactory === "function"
        ? defaultValueFactory()
        : defaultValueFactory;
  });
  return obj;
}

function formatRupiah(num) {
  const n = Number(num) || 0;
  if (n < 0) {
    return `-Rp${Math.abs(n).toLocaleString("id-ID")}`;
  }
  return `Rp${n.toLocaleString("id-ID")}`;
}

function formatNumberInput(num) {
  const n = Number(num) || 0;
  return n > 0 ? n.toLocaleString("id-ID") : "";
}

function CurrencyInput({
  value,
  onChange,
  placeholder = "0",
  className = "",
  onKeyDown,
  ariaLabel,
}) {
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={formatNumberInput(value)}
      onChange={(e) => {
        const digitsOnly = e.target.value.replace(/\D/g, "");
        onChange(digitsOnly === "" ? 0 : Number(digitsOnly));
      }}
      onKeyDown={onKeyDown}
      className={className}
    />
  );
}

/**
 * Pembagian otomatis berbobot dengan pembulatan kelipatan Rp500.
 * Senin-Jumat (hari aktif) mendapat porsi 80%, Sabtu-Minggu (libur) 20%.
 * Contoh: Rp100.000 -> Sen-Jum Rp16.000, Sab-Min Rp10.000.
 */
function calculateSmartDailyAllocation(weeklyAmount) {
  const total = Math.max(0, Math.floor(Number(weeklyAmount) || 0));
  const UNIT = 500;
  const usableTotal = Math.floor(total / UNIT) * UNIT;

  const maxWeekendEach = Math.floor(usableTotal / 2 / UNIT) * UNIT;
  const rawWeekendEach = Math.round((usableTotal * 0.2) / 2 / UNIT) * UNIT;
  const weekendVal = Math.min(rawWeekendEach, maxWeekendEach);

  const weekdayPool = usableTotal - weekendVal * 2;
  const weekdayBase = Math.floor(weekdayPool / weekdays.length / UNIT) * UNIT;
  const remainderUnits = Math.round(
    (weekdayPool - weekdayBase * weekdays.length) / UNIT
  );

  const allocated = {};
  weekdays.forEach((day, idx) => {
    allocated[day] = weekdayBase + (idx < remainderUnits ? UNIT : 0);
  });
  weekendDays.forEach((day) => {
    allocated[day] = weekendVal;
  });

  const nonMultipleRemainder = total - usableTotal;
  if (nonMultipleRemainder > 0) {
    allocated.senin += nonMultipleRemainder;
  }

  return allocated;
}

/**
 * Mendistribusikan surplus (> 0) atau defisit (< 0) ke sisa hari secara merata
 * dengan prioritas kelipatan Rp500 agar target harian tetap mudah dibaca.
 */
function distributeAmount(targetBudgets, amount) {
  const result = [...targetBudgets];
  if (result.length === 0 || amount === 0) return result;

  const UNIT = 500;

  if (amount > 0) {
    const units500 = Math.floor(amount / UNIT);
    const remLess500 = amount % UNIT;
    const perDayUnits = Math.floor(units500 / result.length);
    const extraUnits = units500 % result.length;

    for (let i = 0; i < result.length; i++) {
      result[i] += perDayUnits * UNIT + (i < extraUnits ? UNIT : 0);
    }
    if (remLess500 > 0) {
      result[0] += remLess500;
    }
    return result;
  }

  // Defisit: kurangi secara bertahap dengan prioritas kelipatan 500 tanpa melewati 0
  let deficitToDeduct = -amount;

  let deficitUnits = Math.floor(deficitToDeduct / UNIT);
  while (deficitUnits > 0) {
    const eligibleIndices = result
      .map((b, idx) => (b >= UNIT ? idx : -1))
      .filter((idx) => idx !== -1);
    if (eligibleIndices.length === 0) break;

    const unitsPerDay = Math.max(
      1,
      Math.floor(deficitUnits / eligibleIndices.length)
    );
    let usedUnitsThisRound = 0;

    for (const idx of eligibleIndices) {
      const maxUnitsForDay = Math.floor(result[idx] / UNIT);
      const takeUnits = Math.min(
        maxUnitsForDay,
        unitsPerDay,
        deficitUnits - usedUnitsThisRound
      );
      if (takeUnits > 0) {
        result[idx] -= takeUnits * UNIT;
        usedUnitsThisRound += takeUnits;
        deficitToDeduct -= takeUnits * UNIT;
      }
      if (usedUnitsThisRound >= deficitUnits) break;
    }

    deficitUnits -= usedUnitsThisRound;
    if (usedUnitsThisRound === 0) break;
  }

  // Sisa defisit < 500 atau sisa saat budget hari tersisa < 500
  while (deficitToDeduct > 0) {
    const eligibleIndices = result
      .map((b, idx) => (b > 0 ? idx : -1))
      .filter((idx) => idx !== -1);
    if (eligibleIndices.length === 0) break;

    const perDay = Math.ceil(deficitToDeduct / eligibleIndices.length);
    let deductedThisRound = 0;

    for (const idx of eligibleIndices) {
      const canDeduct = Math.min(result[idx], perDay);
      const toDeduct = Math.min(canDeduct, deficitToDeduct - deductedThisRound);
      result[idx] -= toDeduct;
      deductedThisRound += toDeduct;
      if (deductedThisRound >= deficitToDeduct) break;
    }

    deficitToDeduct -= deductedThisRound;
    if (deductedThisRound === 0) break;
  }

  return result;
}

function getCurrentMonthYearLabel() {
  const now = new Date();
  const month = now.toLocaleString("id-ID", { month: "long" });
  const year = now.getFullYear();
  return { month, year, label: `${month} ${year}` };
}

function getEntryMonthLabel(item) {
  if (!item?.month) return "Lainnya";
  return item.year ? `${item.month} ${item.year}` : item.month;
}

export default function App() {
  const [weeklyBudget, setWeeklyBudget] = useState(() => {
    const saved = localStorage.getItem("weeklyBudget");
    return saved !== null && !isNaN(Number(saved)) ? Number(saved) : 100000;
  });

  const [dailyBudget, setDailyBudget] = useState(() => {
    try {
      const saved = localStorage.getItem("dailyBudget");
      if (saved) {
        const parsed = JSON.parse(saved);
        const sanitized = {};
        days.forEach((day) => {
          sanitized[day] = Number(parsed[day]) || 0;
        });
        return sanitized;
      }
    } catch {
      // fallback
    }
    return calculateSmartDailyAllocation(100000);
  });

  const [transactionsByDay, setTransactionsByDay] = useState(() => {
    try {
      const savedTx = localStorage.getItem("transactionsByDay");
      if (savedTx) {
        const parsed = JSON.parse(savedTx);
        const sanitized = {};
        days.forEach((day) => {
          const list = Array.isArray(parsed[day]) ? parsed[day] : [];
          sanitized[day] = list.map((tx, idx) => ({
            id: tx.id || `${day}-${Date.now()}-${idx}`,
            amount: Math.max(0, Number(tx.amount) || 0),
            note: typeof tx.note === "string" ? tx.note : "",
            source: tx.source || "Cash",
          }));
        });
        return sanitized;
      }

      // Migrasi otomatis dari format `expenses` lama
      const savedOld = localStorage.getItem("expenses");
      if (savedOld) {
        const parsedOld = JSON.parse(savedOld);
        const migrated = {};
        days.forEach((day) => {
          const oldVal = Math.max(0, Number(parsedOld[day]) || 0);
          migrated[day] =
            oldVal > 0
              ? [
                  {
                    id: `migrated-${day}-${Date.now()}`,
                    amount: oldVal,
                    note: "Pengeluaran sebelumnya",
                    source: "Cash",
                  },
                ]
              : [];
        });
        return migrated;
      }
    } catch {
      // fallback
    }
    return createEmptyWeekMap(() => []);
  });

  const [completedDays, setCompletedDays] = useState(() => {
    try {
      const saved = localStorage.getItem("completedDays");
      if (saved) {
        const parsed = JSON.parse(saved);
        const sanitized = {};
        days.forEach((day) => {
          sanitized[day] = Boolean(parsed[day]);
        });
        return sanitized;
      }
    } catch {
      // fallback
    }
    return createEmptyWeekMap(false);
  });

  const [history, setHistory] = useState(() => {
    try {
      const saved = localStorage.getItem("history");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // UI states
  const [expandedDays, setExpandedDays] = useState(() => ({
    senin: true,
    selasa: false,
    rabu: false,
    kamis: false,
    jumat: false,
    sabtu: false,
    minggu: false,
  }));

  const [draftInputs, setDraftInputs] = useState(() =>
    createEmptyWeekMap(() => ({ note: "", amount: 0, source: "Cash" }))
  );

  const [confirmSave, setConfirmSave] = useState(false);
  const [saveWarning, setSaveWarning] = useState("");
  const [confirmResetWeek, setConfirmResetWeek] = useState(false);
  const [confirmDeleteHistoryId, setConfirmDeleteHistoryId] = useState(null);
  const [expandedHistoryIdx, setExpandedHistoryIdx] = useState({});
  const [selectedMonthFilter, setSelectedMonthFilter] = useState("CURRENT");
  const [backupMessage, setBackupMessage] = useState(null);
  const fileInputRef = useRef(null);

  // Hitung total pengeluaran per hari dari rincian transaksi
  const expenses = useMemo(() => {
    const totals = {};
    days.forEach((day) => {
      totals[day] = (transactionsByDay[day] || []).reduce(
        (sum, tx) => sum + (Number(tx.amount) || 0),
        0
      );
    });
    return totals;
  }, [transactionsByDay]);

  useEffect(() => {
    localStorage.setItem("weeklyBudget", String(weeklyBudget));
  }, [weeklyBudget]);

  useEffect(() => {
    localStorage.setItem("dailyBudget", JSON.stringify(dailyBudget));
  }, [dailyBudget]);

  useEffect(() => {
    localStorage.setItem("transactionsByDay", JSON.stringify(transactionsByDay));
    localStorage.setItem("expenses", JSON.stringify(expenses));
  }, [transactionsByDay, expenses]);

  useEffect(() => {
    localStorage.setItem("completedDays", JSON.stringify(completedDays));
  }, [completedDays]);

  useEffect(() => {
    localStorage.setItem("history", JSON.stringify(history));
  }, [history]);

  const totalDailyBudget = Object.values(dailyBudget).reduce(
    (a, b) => (Number(a) || 0) + (Number(b) || 0),
    0
  );

  const unallocatedBudget = (Number(weeklyBudget) || 0) - totalDailyBudget;

  // Indeks hari paling akhir yang aktif (punya transaksi atau ditandai selesai)
  const lastActiveIndex = useMemo(() => {
    let last = -1;
    days.forEach((day, idx) => {
      if (
        completedDays[day] ||
        (transactionsByDay[day] && transactionsByDay[day].length > 0)
      ) {
        last = idx;
      }
    });
    return last;
  }, [completedDays, transactionsByDay]);

  // Redistribusi anggaran berurutan Senin s/d Minggu
  const adjustedBudget = useMemo(() => {
    const result = { ...dailyBudget };

    for (let i = 0; i < days.length; i++) {
      const currentDay = days[i];
      const hasTransactions =
        transactionsByDay[currentDay] &&
        transactionsByDay[currentDay].length > 0;
      const isDayActive = completedDays[currentDay] || hasTransactions;

      if (!isDayActive) continue;

      const spent = Math.max(0, Number(expenses[currentDay]) || 0);
      const budgetForDay = result[currentDay];
      const diff = budgetForDay - spent; // > 0 surplus (carry-over), < 0 defisit

      const futureUncompletedDays = days
        .slice(i + 1)
        .filter((d) => !completedDays[d]);

      if (futureUncompletedDays.length > 0 && diff !== 0) {
        const targetBudgets = futureUncompletedDays.map((d) => result[d]);
        const distributed = distributeAmount(targetBudgets, diff);
        futureUncompletedDays.forEach((d, idx) => {
          result[d] = distributed[idx];
        });
      }
    }

    return result;
  }, [dailyBudget, transactionsByDay, completedDays, expenses]);

  const totalExpense = Object.values(expenses).reduce(
    (a, b) => (Number(a) || 0) + (Number(b) || 0),
    0
  );

  const totalTxCount = days.reduce(
    (sum, day) => sum + (transactionsByDay[day]?.length || 0),
    0
  );

  const remainingActiveBudget = totalDailyBudget - totalExpense;
  const remainingWeeklyBudget = (Number(weeklyBudget) || 0) - totalExpense;

  const percentBase =
    totalDailyBudget > 0 ? totalDailyBudget : Number(weeklyBudget) || 0;
  const percent = percentBase > 0 ? (totalExpense / percentBase) * 100 : 0;

  const sourceTotals = useMemo(() => {
    const map = {};
    PAYMENT_SOURCES.forEach((s) => {
      map[s.id] = { total: 0, count: 0 };
    });
    days.forEach((day) => {
      (transactionsByDay[day] || []).forEach((tx) => {
        const src = map[tx.source] ? tx.source : "Cash";
        map[src].total += Number(tx.amount) || 0;
        map[src].count += 1;
      });
    });
    return map;
  }, [transactionsByDay]);

  const chartData = days.map((day) => ({
    name: day.slice(0, 3).toUpperCase(),
    fullDay: day,
    budget: adjustedBudget[day],
    expense: expenses[day],
  }));

  // Opsi filter bulan di histori
  const currentPeriod = getCurrentMonthYearLabel();
  const availableMonths = useMemo(() => {
    const set = new Set();
    history.forEach((item) => {
      set.add(getEntryMonthLabel(item));
    });
    return Array.from(set);
  }, [history]);

  const filteredHistory = useMemo(() => {
    if (selectedMonthFilter === "ALL") return history;
    const targetLabel =
      selectedMonthFilter === "CURRENT"
        ? currentPeriod.label
        : selectedMonthFilter;

    const matches = history.filter(
      (item) => getEntryMonthLabel(item).toLowerCase() === targetLabel.toLowerCase()
    );

    if (
      selectedMonthFilter === "CURRENT" &&
      matches.length === 0 &&
      history.length > 0
    ) {
      // Fallback ke bulan dari histori terakhir jika bulan berjalan belum ada isinya
      const lastLabel = getEntryMonthLabel(history[history.length - 1]);
      return history.filter(
        (item) => getEntryMonthLabel(item).toLowerCase() === lastLabel.toLowerCase()
      );
    }

    return matches;
  }, [history, selectedMonthFilter, currentPeriod.label]);

  const displayPeriodTitle = useMemo(() => {
    if (selectedMonthFilter === "ALL") return "SEMUA PERIODE";
    if (filteredHistory.length > 0) {
      return getEntryMonthLabel(filteredHistory[0]).toUpperCase();
    }
    return selectedMonthFilter === "CURRENT"
      ? currentPeriod.label.toUpperCase()
      : selectedMonthFilter.toUpperCase();
  }, [selectedMonthFilter, filteredHistory, currentPeriod.label]);

  const monthlyTotal = filteredHistory.reduce(
    (sum, item) => sum + (Number(item.total) || 0),
    0
  );

  // Handlers
  function handleAutoAllocate() {
    setDailyBudget(calculateSmartDailyAllocation(weeklyBudget));
  }

  function toggleDayExpanded(day) {
    setExpandedDays((prev) => ({ ...prev, [day]: !prev[day] }));
  }

  function toggleDayCompleted(day) {
    setCompletedDays((prev) => ({ ...prev, [day]: !prev[day] }));
  }

  function updateDraft(day, field, value) {
    setDraftInputs((prev) => ({
      ...prev,
      [day]: { ...prev[day], [field]: value },
    }));
  }

  function addTransaction(day) {
    const draft = draftInputs[day];
    const amount = Number(draft.amount) || 0;
    if (amount <= 0) return;

    const newTx = {
      id: `tx-${day}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      amount,
      note: draft.note.trim() || "Pengeluaran",
      source: draft.source || "Cash",
    };

    setTransactionsByDay((prev) => ({
      ...prev,
      [day]: [...(prev[day] || []), newTx],
    }));

    setDraftInputs((prev) => ({
      ...prev,
      [day]: { ...prev[day], note: "", amount: 0 },
    }));
    setSaveWarning("");
  }

  function deleteTransaction(day, txId) {
    setTransactionsByDay((prev) => ({
      ...prev,
      [day]: (prev[day] || []).filter((tx) => tx.id !== txId),
    }));
  }

  function handleSaveWeekClick() {
    if (totalExpense === 0 && totalTxCount === 0) {
      setSaveWarning("Belum ada transaksi minggu ini. Isi pengeluaran dulu sebelum menyimpan.");
      return;
    }
    setSaveWarning("");
    setConfirmSave(true);
  }

  function executeSaveWeek() {
    const { month, year } = getCurrentMonthYearLabel();
    const weeksInPeriod = history.filter(
      (item) =>
        item.month?.toLowerCase() === month.toLowerCase() &&
        (!item.year || item.year === year)
    ).length;

    const newEntry = {
      id: `week-${Date.now()}`,
      month,
      year,
      week: weeksInPeriod + 1,
      savedAt: new Date().toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      total: totalExpense,
      data: { ...expenses },
      transactions: transactionsByDay,
      sourceSummary: sourceTotals,
    };

    setHistory([...history, newEntry]);
    setTransactionsByDay(createEmptyWeekMap(() => []));
    setCompletedDays(createEmptyWeekMap(false));
    setConfirmSave(false);
    setSaveWarning("");
  }

  function handleResetWeek() {
    if (!confirmResetWeek) {
      setConfirmResetWeek(true);
      return;
    }
    setTransactionsByDay(createEmptyWeekMap(() => []));
    setCompletedDays(createEmptyWeekMap(false));
    setConfirmResetWeek(false);
    setSaveWarning("");
  }

  function handleDeleteHistory(indexToDelete, itemId, itemKey) {
    if (confirmDeleteHistoryId !== itemKey) {
      setConfirmDeleteHistoryId(itemKey);
      return;
    }
    setHistory((prev) =>
      prev.filter((item, idx) =>
        itemId ? item.id !== itemId : idx !== indexToDelete
      )
    );
    setConfirmDeleteHistoryId(null);
  }

  function handleExportBackup() {
    const payload = {
      app: "BUDGET_APP_SEVENTH_SYSTEM",
      version: 2,
      exportedAt: new Date().toISOString(),
      weeklyBudget,
      dailyBudget,
      transactionsByDay,
      completedDays,
      history,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const dateStr = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `budget-backup-${dateStr}.json`;
    link.click();
    URL.revokeObjectURL(url);

    setBackupMessage({
      type: "success",
      text: `Backup berhasil diunduh (budget-backup-${dateStr}.json)`,
    });
  }

  function handleImportBackup(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target.result);
        if (typeof parsed !== "object" || parsed === null) {
          throw new Error("Format tidak valid");
        }

        if (typeof parsed.weeklyBudget === "number") {
          setWeeklyBudget(Math.max(0, parsed.weeklyBudget));
        }
        if (parsed.dailyBudget && typeof parsed.dailyBudget === "object") {
          const nextDaily = {};
          days.forEach((d) => {
            nextDaily[d] = Math.max(0, Number(parsed.dailyBudget[d]) || 0);
          });
          setDailyBudget(nextDaily);
        }
        if (parsed.transactionsByDay && typeof parsed.transactionsByDay === "object") {
          const nextTx = {};
          days.forEach((d) => {
            const arr = Array.isArray(parsed.transactionsByDay[d])
              ? parsed.transactionsByDay[d]
              : [];
            nextTx[d] = arr.map((tx, idx) => ({
              id: tx.id || `${d}-${Date.now()}-${idx}`,
              amount: Math.max(0, Number(tx.amount) || 0),
              note: typeof tx.note === "string" ? tx.note : "Pengeluaran",
              source: tx.source || "Cash",
            }));
          });
          setTransactionsByDay(nextTx);
        }
        if (parsed.completedDays && typeof parsed.completedDays === "object") {
          const nextComp = {};
          days.forEach((d) => {
            nextComp[d] = Boolean(parsed.completedDays[d]);
          });
          setCompletedDays(nextComp);
        }
        if (Array.isArray(parsed.history)) {
          setHistory(parsed.history);
        }

        setBackupMessage({
          type: "success",
          text: "Data backup berhasil dipulihkan!",
        });
      } catch {
        setBackupMessage({
          type: "error",
          text: "Gagal membaca file. Pastikan file adalah hasil export .JSON dari aplikasi ini.",
        });
      } finally {
        e.target.value = "";
      }
    };
    reader.readAsText(file);
  }

  return (
    <div className="min-h-screen bg-[#050816] text-white font-mono overflow-x-hidden relative">
      {/* PIXEL BACKGROUND */}
      <div className="absolute inset-0 opacity-10 pointer-events-none bg-[linear-gradient(to_right,#22c55e_1px,transparent_1px),linear-gradient(to_bottom,#22c55e_1px,transparent_1px)] bg-[size:32px_32px]" />

      {/* GLOW */}
      <div className="absolute top-0 left-0 w-[400px] h-[400px] bg-green-500/10 blur-3xl rounded-full pointer-events-none" />

      <div className="relative z-10 max-w-7xl mx-auto p-4 md:p-6 grid lg:grid-cols-2 gap-6 items-start">
        {/* LEFT PANEL */}
        <div
          className="bg-[#071018] border-4 border-green-400 p-5 md:p-6 shadow-[0_0_30px_rgba(34,197,94,0.25)]"
          style={{
            clipPath:
              "polygon(0px 8px, 8px 8px, 8px 0px, calc(100% - 8px) 0px, calc(100% - 8px) 8px, 100% 8px, 100% calc(100% - 8px), calc(100% - 8px) calc(100% - 8px), calc(100% - 0px) 100%, 8px 100%, 8px calc(100% - 8px), 0px calc(100% - 8px))",
          }}
        >
          {/* HEADER */}
          <div className="flex justify-between items-center mb-8">
            <div>
              <h1 className="text-3xl md:text-4xl text-green-400 tracking-widest drop-shadow-[0_0_10px_#22c55e]">
                BUDGET APP
              </h1>
              <p className="text-xs text-green-700 mt-1">Seventh_System</p>
            </div>
            <div className="border-2 border-green-400 w-14 h-14 flex items-center justify-center text-2xl bg-black">
              🌿
            </div>
          </div>

          {/* WEEKLY BUDGET */}
          <div className="mb-8">
            <div className="mb-3">
              <h2 className="text-xl text-green-300 tracking-widest">
                WEEKLY BUDGET
              </h2>
              <p className="text-[11px] text-green-700">
                Atur batas pengeluaran mingguan
              </p>
            </div>

            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-cyan-600 text-lg">
                Rp
              </span>
              <CurrencyInput
                ariaLabel="Weekly Budget"
                value={weeklyBudget}
                onChange={(val) => setWeeklyBudget(val)}
                className="w-full bg-black border-2 border-cyan-400 pl-12 pr-4 py-3 text-cyan-300 text-lg outline-none focus:shadow-[0_0_12px_#22d3ee]"
              />
            </div>
          </div>

          {/* DAILY BUDGET */}
          <div className="mb-8">
            <div className="mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="border-l-4 border-yellow-400 pl-3">
                <h2 className="text-2xl text-yellow-300 tracking-widest">
                  DAILY BUDGET
                </h2>
                <p className="text-[11px] text-yellow-700">
                  Konfigurasi alokasi setiap hari
                </p>
              </div>

              <button
                type="button"
                onClick={handleAutoAllocate}
                title="Bagi otomatis ke kelipatan Rp500 (Senin-Jumat aktif 80%, Sabtu-Minggu libur 20%)"
                className="px-3 py-2 text-xs border border-yellow-400 bg-yellow-950/30 text-yellow-300 hover:bg-yellow-400 hover:text-black transition-all cursor-pointer tracking-wide"
              >
                ⚡ AUTO ALOKASI (SEN-JUM AKTIF)
              </button>
            </div>

            <div className="space-y-2.5">
              {days.map((day) => {
                const isWeekend = weekendDays.includes(day);
                return (
                  <div
                    key={day}
                    className="flex items-center justify-between bg-black border border-yellow-500/30 px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="uppercase text-yellow-300 w-20">
                        {day}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 border ${
                          isWeekend
                            ? "border-slate-700 text-slate-400"
                            : "border-yellow-700/50 text-yellow-600"
                        }`}
                      >
                        {isWeekend ? "LIBUR" : "AKTIF"}
                      </span>
                    </div>

                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-yellow-700 text-xs">
                        Rp
                      </span>
                      <CurrencyInput
                        ariaLabel={`Budget harian ${day}`}
                        value={dailyBudget[day]}
                        onChange={(val) =>
                          setDailyBudget({
                            ...dailyBudget,
                            [day]: val,
                          })
                        }
                        className="bg-[#0f172a] border border-yellow-400 text-yellow-300 pl-8 pr-2 py-1 w-32 text-right outline-none focus:shadow-[0_0_8px_rgba(250,204,21,0.3)]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* SINKRONISASI WEEKLY VS DAILY */}
            <div className="mt-4 space-y-2">
              <div className="flex justify-between text-xs text-slate-400 px-1">
                <span>Total Alokasi Harian:</span>
                <span className="text-yellow-300">
                  {formatRupiah(totalDailyBudget)} / {formatRupiah(weeklyBudget)}
                </span>
              </div>

              {unallocatedBudget > 0 && (
                <div className="border border-cyan-500/70 bg-cyan-950/30 p-3 text-cyan-300 text-xs">
                  💰 SISA BELUM DIALOKASIKAN:{" "}
                  <span className="font-bold text-cyan-200">
                    {formatRupiah(unallocatedBudget)}
                  </span>{" "}
                  (Bisa disisihkan / ditabung ke rekening lain)
                </div>
              )}

              {unallocatedBudget === 0 && (
                <div className="border border-green-500/50 bg-green-950/20 p-2.5 text-green-400 text-xs">
                  ✓ ALOKASI PAS 100% SESUAI WEEKLY BUDGET
                </div>
              )}

              {unallocatedBudget < 0 && (
                <div className="border border-red-500 bg-red-950/20 p-3 text-red-400 text-xs animate-pulse">
                  ⚠ BATAS HARIAN MELEBIHI BUDGET MINGGUAN (+
                  {formatRupiah(Math.abs(unallocatedBudget))})
                </div>
              )}
            </div>
          </div>

          {/* INPUT PENGELUARAN PER TRANSAKSI */}
          <div className="mb-8">
            <div className="mb-4 border-l-4 border-red-400 pl-3">
              <h2 className="text-2xl text-red-300 tracking-widest">
                INPUT PENGELUARAN
              </h2>
              <p className="text-[11px] text-red-700">
                Catat per transaksi, keterangan, sumber dana & tutup hari
              </p>
            </div>

            <div className="space-y-3">
              {days.map((day, idx) => {
                const dayTxs = transactionsByDay[day] || [];
                const dayTotal = expenses[day] || 0;
                const dayTarget = adjustedBudget[day];
                const isExpanded = Boolean(expandedDays[day]);
                const isCompleted = Boolean(completedDays[day]);
                const isOver = dayTotal > dayTarget;
                const needsZeroHint =
                  !isCompleted &&
                  dayTxs.length === 0 &&
                  lastActiveIndex > idx;
                const draft = draftInputs[day];

                return (
                  <div
                    key={day}
                    className={`border bg-black transition-all ${
                      isExpanded
                        ? "border-red-400/80 shadow-[0_0_12px_rgba(248,113,113,0.15)]"
                        : "border-red-500/30"
                    }`}
                  >
                    {/* ROW HEADER */}
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => toggleDayCompleted(day)}
                          title="Tandai hari selesai agar sisa/Rp0 diteruskan ke hari berikutnya"
                          className={`px-2 py-1 text-[10px] border transition-all cursor-pointer ${
                            isCompleted
                              ? "border-green-400 bg-green-500/20 text-green-300"
                              : "border-slate-700 bg-slate-900/60 text-slate-400 hover:border-green-500/60 hover:text-green-400"
                          }`}
                        >
                          {isCompleted ? "✓ SELESAI" : "○ TUTUP"}
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleDayExpanded(day)}
                          className="flex items-center gap-2 text-left cursor-pointer group"
                        >
                          <span className="uppercase text-red-300 font-bold group-hover:text-red-200">
                            {day}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 border border-slate-700 text-slate-400">
                            {dayTxs.length} tx
                          </span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleDayExpanded(day)}
                        className="flex items-center gap-3 text-right cursor-pointer ml-auto"
                      >
                        <div>
                          <div
                            className={`text-sm font-bold ${
                              dayTotal > 0 ? "text-red-300" : "text-slate-500"
                            }`}
                          >
                            {formatRupiah(dayTotal)}
                          </div>
                          <div
                            className={`text-[10px] ${
                              isOver ? "text-red-400" : "text-green-400"
                            }`}
                          >
                            Target: {formatRupiah(dayTarget)}
                          </div>
                        </div>

                        <span className="text-xs border border-red-500/40 px-2 py-1 text-red-300">
                          {isExpanded ? "▲" : "+"}
                        </span>
                      </button>
                    </div>

                    {/* HINT HARI RP 0 SEBELUM HARI AKTIF */}
                    {needsZeroHint && (
                      <div className="px-3 pb-2 flex items-center justify-between gap-2 text-[11px] text-amber-400 bg-amber-950/20 border-t border-amber-500/20 pt-1.5">
                        <span>
                          Hari {day} Rp0? Tandai selesai untuk carry-over budgetnya
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleDayCompleted(day)}
                          className="px-2 py-0.5 border border-amber-400 text-amber-300 hover:bg-amber-400 hover:text-black cursor-pointer shrink-0"
                        >
                          Tandai Selesai
                        </button>
                      </div>
                    )}

                    {/* EXPANDED TRANSACTION PANEL */}
                    {isExpanded && (
                      <div className="border-t border-red-500/20 bg-[#050a14] p-3 space-y-3">
                        {/* FORM TAMBAH TRANSAKSI */}
                        <div className="space-y-2 border border-slate-800 bg-black/60 p-2.5">
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                            <input
                              type="text"
                              placeholder="Keterangan (mis: Sarapan, Kopi)"
                              value={draft.note}
                              onChange={(e) =>
                                updateDraft(day, "note", e.target.value)
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") addTransaction(day);
                              }}
                              className="sm:col-span-6 bg-[#0f172a] border border-slate-700 focus:border-cyan-400 text-white text-xs px-2.5 py-2 outline-none"
                            />

                            <div className="sm:col-span-4 relative">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-red-700 text-xs">
                                Rp
                              </span>
                              <CurrencyInput
                                ariaLabel={`Nominal transaksi ${day}`}
                                value={draft.amount}
                                onChange={(val) =>
                                  updateDraft(day, "amount", val)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") addTransaction(day);
                                }}
                                className="w-full bg-[#0f172a] border border-red-400/70 focus:border-red-300 text-red-300 text-xs pl-8 pr-2 py-2 text-right outline-none"
                              />
                            </div>

                            <button
                              type="button"
                              onClick={() => addTransaction(day)}
                              disabled={draft.amount <= 0}
                              className="sm:col-span-2 py-2 px-2 text-xs border border-green-400 text-green-300 hover:bg-green-400 hover:text-black disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
                            >
                              + ADD
                            </button>
                          </div>

                          {/* PILIH SUMBER DANA */}
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="text-[10px] text-slate-500 mr-1">
                              DANA:
                            </span>
                            {PAYMENT_SOURCES.map((src) => {
                              const isSelected = draft.source === src.id;
                              return (
                                <button
                                  key={src.id}
                                  type="button"
                                  onClick={() =>
                                    updateDraft(day, "source", src.id)
                                  }
                                  className={`text-[11px] px-2 py-0.5 border transition-all cursor-pointer ${
                                    isSelected
                                      ? src.activeClass
                                      : "border-slate-800 text-slate-500 hover:text-slate-300"
                                  }`}
                                >
                                  {src.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* DAFTAR TRANSAKSI */}
                        {dayTxs.length === 0 ? (
                          <div className="text-[11px] text-slate-600 text-center py-2">
                            Belum ada transaksi di hari {day}
                          </div>
                        ) : (
                          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                            {dayTxs.map((tx) => {
                              const srcMeta = getSourceMeta(tx.source);
                              return (
                                <div
                                  key={tx.id}
                                  className="flex items-center justify-between gap-2 bg-black border border-slate-800 px-2.5 py-1.5 text-xs"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={`text-[10px] px-1.5 py-0.5 border shrink-0 ${srcMeta.badgeClass}`}
                                    >
                                      {srcMeta.label}
                                    </span>
                                    <span className="text-slate-300 truncate">
                                      {tx.note}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-2.5 shrink-0">
                                    <span className="text-red-300">
                                      {formatRupiah(tx.amount)}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        deleteTransaction(day, tx.id)
                                      }
                                      title="Hapus transaksi"
                                      className="text-slate-500 hover:text-red-400 px-1 cursor-pointer"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* PROGRESS */}
          <div className="mb-6">
            <div className="flex justify-between text-sm mb-2">
              <span className="text-cyan-300">PROGRES ALOKASI</span>
              <span>{Math.floor(percent)}%</span>
            </div>

            <div className="w-full h-5 border-2 border-cyan-400 bg-black overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${
                  percent > 90
                    ? "bg-red-500"
                    : percent > 70
                    ? "bg-yellow-400"
                    : "bg-green-400"
                }`}
                style={{
                  width: `${Math.min(Math.max(percent, 0), 100)}%`,
                }}
              />
            </div>
          </div>

          {/* SUMMARY */}
          <div className="grid grid-cols-2 gap-4">
            <div className="border border-green-500 p-4 bg-black">
              <p className="text-xs text-green-700 mb-1">TOTAL TERPAKAI</p>
              <h2 className="text-xl md:text-2xl text-green-400">
                {formatRupiah(totalExpense)}
              </h2>
              <p className="text-[10px] text-green-800 mt-1">
                {totalTxCount} transaksi minggu ini
              </p>
            </div>

            <div
              className={`border p-4 bg-black ${
                remainingActiveBudget < 0 ? "border-red-500" : "border-cyan-500"
              }`}
            >
              <p
                className={`text-xs mb-1 ${
                  remainingActiveBudget < 0 ? "text-red-700" : "text-cyan-700"
                }`}
              >
                SISA ALOKASI HARIAN
              </p>
              <h2
                className={`text-xl md:text-2xl ${
                  remainingActiveBudget < 0 ? "text-red-400" : "text-cyan-300"
                }`}
              >
                {formatRupiah(remainingActiveBudget)}
              </h2>
              {totalDailyBudget !== weeklyBudget && (
                <p className="text-[10px] text-slate-400 mt-1">
                  Total sisa weekly: {formatRupiah(remainingWeeklyBudget)}
                </p>
              )}
            </div>
          </div>

          {/* SAVE & RESET */}
          {saveWarning && (
            <div className="mt-4 border border-amber-500 bg-amber-950/30 p-2.5 text-amber-300 text-xs">
              ⚠ {saveWarning}
            </div>
          )}

          {confirmSave ? (
            <div className="mt-6 border-2 border-green-400 bg-green-950/20 p-3 space-y-2.5">
              <p className="text-xs text-green-300">
                Simpan pengeluaran minggu ini ({formatRupiah(totalExpense)}) ke
                histori dan reset catatan minggu berjalan?
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={executeSaveWeek}
                  className="py-2 border border-green-400 bg-green-400 text-black font-bold text-xs tracking-widest cursor-pointer hover:bg-green-300"
                >
                  YA, SIMPAN
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmSave(false)}
                  className="py-2 border border-slate-600 text-slate-300 text-xs tracking-widest cursor-pointer hover:bg-slate-800"
                >
                  BATAL
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={handleSaveWeekClick}
                className="flex-1 py-3 border-2 border-green-400 text-green-300 hover:bg-green-400 hover:text-black transition-all duration-300 tracking-widest cursor-pointer text-sm"
              >
                SIMPAN DATA MINGGUAN
              </button>

              <button
                type="button"
                onClick={handleResetWeek}
                onMouseLeave={() => setConfirmResetWeek(false)}
                className={`py-3 px-4 border-2 transition-all duration-300 tracking-widest cursor-pointer text-xs ${
                  confirmResetWeek
                    ? "border-red-500 bg-red-500 text-black font-bold"
                    : "border-red-500/60 text-red-400 hover:border-red-400"
                }`}
              >
                {confirmResetWeek ? "YAKIN RESET?" : "RESET MINGGU"}
              </button>
            </div>
          )}
        </div>

        {/* RIGHT PANEL */}
        <div
          className="bg-[#071018] border-4 border-cyan-400 p-5 md:p-6 shadow-[0_0_30px_rgba(34,211,238,0.25)]"
          style={{
            clipPath:
              "polygon(0px 8px, 8px 8px, 8px 0px, calc(100% - 8px) 0px, calc(100% - 8px) 8px, 100% 8px, 100% calc(100% - 8px), calc(100% - 8px) calc(100% - 8px), calc(100% - 0px) 100%, 8px 100%, 8px calc(100% - 8px), 0px calc(100% - 8px))",
          }}
        >
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-2xl md:text-3xl text-cyan-300 tracking-widest">
                ANALISIS PENGELUARAN
              </h2>
              <p className="text-xs text-cyan-700 mt-1">
                GRAFIK PENGELUARAN HARIAN
              </p>
            </div>

            {/* LEGENDA GRAFIK */}
            <div className="flex items-center gap-4 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 bg-[#22c55e] inline-block rounded-sm" />
                <span className="text-green-400">Target Budget</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 bg-[#ef4444] inline-block rounded-sm" />
                <span className="text-red-400">Pengeluaran</span>
              </div>
            </div>
          </div>

          {/* CHART */}
          <div className="h-[320px] border border-cyan-500 bg-black p-3 md:p-4 mb-6 flex items-center justify-center">
            <div className="w-full h-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{
                    top: 16,
                    right: 12,
                    left: 0,
                    bottom: 8,
                  }}
                  barCategoryGap="24%"
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#083344" />

                  <XAxis
                    dataKey="name"
                    stroke="#67e8f9"
                    tick={{
                      fontSize: 12,
                      fill: "#67e8f9",
                    }}
                    axisLine={false}
                    tickLine={false}
                  />

                  <YAxis
                    stroke="#67e8f9"
                    tick={{
                      fontSize: 11,
                      fill: "#67e8f9",
                    }}
                    tickFormatter={(v) =>
                      v >= 1000 ? `${Math.round(v / 1000)}rb` : `${v}`
                    }
                    width={46}
                    axisLine={false}
                    tickLine={false}
                  />

                  <Tooltip
                    cursor={{
                      fill: "rgba(255,255,255,0.08)",
                    }}
                    contentStyle={{
                      backgroundColor: "#020617",
                      border: "2px solid #22d3ee",
                      color: "#67e8f9",
                      fontFamily: "monospace",
                    }}
                    labelFormatter={(_, payload) =>
                      payload?.[0]?.payload?.fullDay
                        ? payload[0].payload.fullDay.toUpperCase()
                        : ""
                    }
                    formatter={(value, name) => [
                      formatRupiah(value),
                      name === "budget" ? "Target Budget" : "Pengeluaran",
                    ]}
                  />

                  <Bar
                    dataKey="budget"
                    fill="#22c55e"
                    radius={[4, 4, 0, 0]}
                    barSize={22}
                  />

                  <Bar
                    dataKey="expense"
                    fill="#ef4444"
                    radius={[4, 4, 0, 0]}
                    barSize={22}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* REKAP SUMBER DANA MINGGU INI */}
          <div className="mb-8">
            <p className="text-xs text-cyan-600 mb-2.5 tracking-wider uppercase">
              PENGELUARAN PER SUMBER DANA (MINGGU INI)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {PAYMENT_SOURCES.map((src) => {
                const stat = sourceTotals[src.id] || { total: 0, count: 0 };
                return (
                  <div
                    key={src.id}
                    className={`border p-2.5 bg-black ${src.badgeClass}`}
                  >
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="font-bold">{src.label}</span>
                      <span className="opacity-70">{stat.count}x</span>
                    </div>
                    <div className="text-sm font-bold text-white">
                      {formatRupiah(stat.total)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* HISTORY */}
          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="border-l-4 border-cyan-400 pl-3">
                <h2 className="text-2xl text-cyan-300 tracking-widest">
                  HISTORI PERBULAN
                </h2>
                <p className="text-[11px] text-cyan-700">
                  Rekap pengeluaran bulanan & rincian mingguan
                </p>
              </div>

              {availableMonths.length > 0 && (
                <select
                  aria-label="Filter bulan histori"
                  value={selectedMonthFilter}
                  onChange={(e) => setSelectedMonthFilter(e.target.value)}
                  className="bg-black border border-cyan-500 text-cyan-300 text-xs px-2.5 py-1.5 outline-none cursor-pointer"
                >
                  <option value="CURRENT">
                    Bulan Aktif ({currentPeriod.label})
                  </option>
                  <option value="ALL">Semua Periode</option>
                  {availableMonths.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-4 max-h-[420px] overflow-auto pr-2">
              {filteredHistory.length === 0 ? (
                <div className="border border-cyan-900/50 p-6 text-center text-cyan-700 text-xs">
                  BELUM ADA DATA HISTORI TERSIMPAN
                </div>
              ) : (
                filteredHistory.map((item, index) => {
                  const historyIndex = history.indexOf(item);
                  const itemKey = item.id || `hist-${historyIndex}`;
                  const isConfirmingDelete = confirmDeleteHistoryId === itemKey;
                  const isDetailOpen = Boolean(expandedHistoryIdx[itemKey]);
                  const hasDetailTx =
                    item.transactions &&
                    days.some((d) => (item.transactions[d] || []).length > 0);

                  return (
                    <div
                      key={itemKey}
                      className="border border-cyan-500 bg-black p-4"
                    >
                      <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
                        <div>
                          <span className="text-cyan-300 text-base md:text-lg tracking-widest block">
                            {item.week
                              ? `MINGGU ${item.week} - `
                              : `SESI ${index + 1} - `}
                            {getEntryMonthLabel(item).toUpperCase()}
                          </span>
                          {item.savedAt && (
                            <span className="text-[10px] text-cyan-700">
                              Disimpan: {item.savedAt}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-green-400 font-bold">
                            {formatRupiah(item.total)}
                          </span>

                          <button
                            type="button"
                            onClick={() =>
                              handleDeleteHistory(
                                historyIndex,
                                item.id,
                                itemKey
                              )
                            }
                            onMouseLeave={() => {
                              if (isConfirmingDelete) {
                                setConfirmDeleteHistoryId(null);
                              }
                            }}
                            className={`text-[10px] px-2 py-1 border transition-all cursor-pointer ${
                              isConfirmingDelete
                                ? "border-red-500 bg-red-500 text-black font-bold"
                                : "border-red-500/50 text-red-400 hover:border-red-400"
                            }`}
                          >
                            {isConfirmingDelete ? "YAKIN HAPUS?" : "HAPUS"}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {days.map((day) => (
                          <div
                            key={day}
                            className="flex justify-between text-xs border border-cyan-900 px-2 py-1"
                          >
                            <span className="text-cyan-700">{day}</span>
                            <span className="text-cyan-300">
                              {formatRupiah(item.data?.[day])}
                            </span>
                          </div>
                        ))}
                      </div>

                      {hasDetailTx && (
                        <div className="mt-3 pt-2 border-t border-cyan-900/60">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedHistoryIdx((prev) => ({
                                ...prev,
                                [itemKey]: !prev[itemKey],
                              }))
                            }
                            className="text-[11px] text-cyan-400 hover:text-cyan-200 cursor-pointer"
                          >
                            {isDetailOpen
                              ? "▲ Sembunyikan Rincian Transaksi"
                              : "▼ Lihat Rincian Transaksi"}
                          </button>

                          {isDetailOpen && (
                            <div className="mt-2 space-y-2 max-h-48 overflow-y-auto pr-1">
                              {days.map((day) => {
                                const list = item.transactions[day] || [];
                                if (list.length === 0) return null;
                                return (
                                  <div key={day} className="text-[11px]">
                                    <div className="uppercase text-cyan-600 mb-1">
                                      {day}
                                    </div>
                                    <div className="space-y-1 pl-2 border-l border-cyan-900">
                                      {list.map((tx, tIdx) => (
                                        <div
                                          key={tx.id || tIdx}
                                          className="flex justify-between gap-2 text-slate-300"
                                        >
                                          <span className="truncate">
                                            [{tx.source}] {tx.note}
                                          </span>
                                          <span className="text-red-300 shrink-0">
                                            {formatRupiah(tx.amount)}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* TOTAL */}
            <div className="mt-6 border-2 border-green-500 bg-black p-4 flex justify-between items-center">
              <div>
                <p className="text-xs text-green-700">
                  TOTAL {displayPeriodTitle}
                </p>
                <h2 className="text-2xl text-green-400">
                  {formatRupiah(monthlyTotal)}
                </h2>
              </div>
            </div>
          </div>

          {/* BACKUP & RESTORE DATA LOKAL GRATIS */}
          <div className="mt-8 border border-slate-700 bg-black/70 p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-xs text-cyan-300 tracking-widest uppercase">
                  BACKUP & RESTORE DATA (.JSON)
                </h3>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Simpan salinan data ke HP/Laptop secara gratis tanpa server
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="px-3 py-1.5 text-[11px] border border-cyan-400 text-cyan-300 hover:bg-cyan-400 hover:text-black transition-all cursor-pointer"
                >
                  ⬇ EXPORT
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 text-[11px] border border-green-400 text-green-300 hover:bg-green-400 hover:text-black transition-all cursor-pointer"
                >
                  ⬆ IMPORT
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportBackup}
                  className="hidden"
                />
              </div>
            </div>

            {backupMessage && (
              <div
                className={`mt-2.5 text-[11px] p-2 border ${
                  backupMessage.type === "success"
                    ? "border-green-500/50 bg-green-950/20 text-green-300"
                    : "border-red-500/50 bg-red-950/20 text-red-300"
                }`}
              >
                {backupMessage.text}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
