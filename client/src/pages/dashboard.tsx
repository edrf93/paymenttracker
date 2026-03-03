import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { DollarSign, Users, Clock, CheckCircle, ChevronLeft, ChevronRight, FilterX, Search } from "lucide-react";
import { Link, useLocation } from "wouter";
import { format } from "date-fns";
import type { Client, Revenue } from "@shared/schema";

function getMonthOptions() {
  const months = [];
  for (let i = 1; i <= 12; i++) {
    months.push({
      value: String(i).padStart(2, '0'),
      label: new Date(2024, i - 1, 1).toLocaleString('en-US', { month: 'long' })
    });
  }
  return months;
}

function getYearOptions() {
  const years = [];
  for (let y = 2025; y <= 2036; y++) {
    years.push(String(y));
  }
  return years;
}

function getMonthEndDate(monthStr: string): Date {
  const [year, month] = monthStr.split('-').map(Number);
  return new Date(year, month, 0, 23, 59, 59, 999);
}

function isPaymentTermElapsed(monthStr: string, paymentTermDays: number): boolean {
  const monthEnd = getMonthEndDate(monthStr);
  const dueDate = new Date(monthEnd);
  dueDate.setDate(dueDate.getDate() + paymentTermDays);
  return new Date() >= dueDate;
}

/**
 * OVERDUE DEFINITION: A payment is considered overdue when ALL of the following are true:
 * 1. Payment term has elapsed (calculated from month-end + payment term days)
 * 2. Cumulative unpaid balance meets or exceeds minimum threshold
 * 3. The revenue is still unpaid
 * Invoice receipt status does NOT affect overdue determination.
 */
function getClientPaymentStatus(client: Client, revenues: Revenue[], selectedMonth: string | null) {
  const clientRevenues = revenues.filter(r => r.clientId === client.id);
  const unpaidRevenues = clientRevenues.filter(r => !r.isPaid);
  const unpaidBalance = unpaidRevenues.reduce((sum, r) => sum + parseFloat(r.amount), 0);
  const threshold = parseFloat(client.minimumThreshold);
  
  // Eligible for payment: invoice received + term elapsed
  const eligibleRevenues = unpaidRevenues.filter(r => {
    if (!(r.invoiceReceived && r.invoiceFilePath)) return false;
    return isPaymentTermElapsed(r.month, client.paymentTermDays || 30);
  });

  // Overdue: term elapsed + threshold met + unpaid (invoice status irrelevant)
  const overdueRevenues = unpaidRevenues.filter(r => {
    const termElapsed = isPaymentTermElapsed(r.month, client.paymentTermDays || 30);
    return termElapsed && unpaidBalance >= threshold;
  });
  
  const hasOverdue = overdueRevenues.length > 0;
  
  const eligibleAmount = eligibleRevenues.reduce((sum, r) => sum + parseFloat(r.amount), 0);
  const thresholdMetByEligible = eligibleAmount >= threshold;
  const isReadyToPay = eligibleRevenues.length > 0 && thresholdMetByEligible;

  if (selectedMonth) {
    // MONTHLY VIEW: status based only on that specific month's conditions
    const monthRevenues = clientRevenues.filter(r => r.month === selectedMonth);
    const monthTotal = monthRevenues.reduce((sum, r) => sum + parseFloat(r.amount), 0);
    const monthPaid = monthRevenues.filter(r => r.isPaid).reduce((sum, r) => sum + parseFloat(r.amount), 0);
    const monthUnpaid = monthTotal - monthPaid;
    const hasMonthData = monthRevenues.length > 0;
    const allMonthPaid = monthRevenues.length > 0 && monthRevenues.every(r => r.isPaid);
    const monthInvoicesReceived = monthRevenues.length > 0 && monthRevenues.every(r => r.invoiceReceived && r.invoiceFilePath);

    const monthUnpaidAmount = monthRevenues.filter(r => !r.isPaid).reduce((sum, r) => sum + parseFloat(r.amount), 0);
    const monthTermElapsed = isPaymentTermElapsed(selectedMonth, client.paymentTermDays || 30);
    const monthHasInvoice = monthRevenues.some(r => !r.isPaid && r.invoiceReceived && r.invoiceFilePath);
    // Cumulative unpaid only counts selected month and earlier (not future months)
    const cumulativeUpToMonth = unpaidRevenues
      .filter(r => r.month <= selectedMonth)
      .reduce((sum, r) => sum + parseFloat(r.amount), 0);
    const cumulativeThresholdMet = cumulativeUpToMonth >= threshold;

    let monthStatusLabel = "No Balance";
    let statusReason = "";
    if (allMonthPaid) {
      monthStatusLabel = "Paid";
    } else if (monthHasInvoice && monthTermElapsed && cumulativeThresholdMet) {
      monthStatusLabel = "Ready to Pay";
    } else if (cumulativeThresholdMet) {
      monthStatusLabel = "Threshold Met";
      const reasons: string[] = [];
      if (!monthHasInvoice) reasons.push("Pending Invoice");
      if (!monthTermElapsed) reasons.push("Term Not Elapsed");
      statusReason = reasons.join(" · ");
    } else if (monthUnpaidAmount > 0) {
      monthStatusLabel = "Accumulating";
    }

    const hasMonthOverdue = monthRevenues.some(r => !r.isPaid) && monthTermElapsed && cumulativeUpToMonth >= threshold;

    return {
      monthTotal,
      monthPaid,
      monthUnpaid,
      cumulativeUnpaid: cumulativeUpToMonth,
      thresholdMet: cumulativeThresholdMet,
      isReadyToPay: monthHasInvoice && monthTermElapsed && cumulativeThresholdMet,
      readyToPayAmount: eligibleAmount,
      hasOverdue: hasMonthOverdue,
      hasMonthData,
      allMonthPaid,
      monthInvoicesReceived,
      statusLabel: monthStatusLabel,
      statusReason
    };
  }

  // TOTAL VIEW: if any month is ready to pay, show "Ready to Pay"
  let statusLabel = "No Balance";
  let statusReason = "";
  if (isReadyToPay) statusLabel = "Ready to Pay";
  else if (unpaidBalance >= threshold) {
    statusLabel = "Threshold Met";
    const hasAnyInvoice = unpaidRevenues.some(r => r.invoiceReceived && r.invoiceFilePath);
    const hasAnyTermElapsed = unpaidRevenues.some(r => isPaymentTermElapsed(r.month, client.paymentTermDays || 30));
    const reasons: string[] = [];
    if (!hasAnyInvoice) reasons.push("Pending Invoice");
    if (!hasAnyTermElapsed) reasons.push("Term Not Elapsed");
    if (hasAnyInvoice && hasAnyTermElapsed) reasons.push("Eligible Amount Below Threshold");
    statusReason = reasons.join(" · ");
  }
  else if (unpaidBalance > 0) statusLabel = "Accumulating";

  return {
    monthTotal: 0,
    monthPaid: 0,
    monthUnpaid: 0,
    cumulativeUnpaid: unpaidBalance,
    thresholdMet: unpaidBalance >= threshold,
    isReadyToPay,
    readyToPayAmount: eligibleAmount,
    hasOverdue,
    hasMonthData: false,
    allMonthPaid: false,
    monthInvoicesReceived: false,
    statusLabel,
    statusReason
  };
}

export default function DashboardPage() {
  const [location] = useLocation();
  const queryParams = new URLSearchParams(window.location.search);
  const initialViewMode = queryParams.get('view') === 'monthly' ? 'monthly' : 'total';
  
  const [viewMode, setViewMode] = useState<'total' | 'monthly'>(initialViewMode);
  const now = new Date();
  const defaultDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const [selectedMonth, setSelectedMonth] = useState(String(defaultDate.getMonth() + 1).padStart(2, '0'));
  const [selectedYear, setSelectedYear] = useState(String(defaultDate.getFullYear()));
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [paymentFilter, setPaymentFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortConfig, setSortConfig] = useState<{ key: string; order: 'asc' | 'desc' | null }>({ key: 'cumulativeUnpaid', order: null });
  
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (viewMode === 'monthly') {
      params.set('view', 'monthly');
    } else {
      params.delete('view');
    }
    const newRelativePathQuery = window.location.pathname + (params.toString() ? '?' + params.toString() : '');
    window.history.replaceState(null, '', newRelativePathQuery);
  }, [viewMode]);
  
  const selectedMonthStr = `${selectedYear}-${selectedMonth}`;
  const selectedMonthLabel = new Date(parseInt(selectedYear), parseInt(selectedMonth) - 1, 1)
    .toLocaleString('en-US', { month: 'long', year: 'numeric' });

  const { data: clients, isLoading: clientsLoading } = useQuery<Client[]>({
    queryKey: ['/api/clients'],
  });

  const { data: revenues, isLoading: revenuesLoading } = useQuery<Revenue[]>({
    queryKey: ['/api/revenues'],
  });

  const isLoading = clientsLoading || revenuesLoading;

  const navigateMonth = (direction: number) => {
    let newMonth = parseInt(selectedMonth) + direction;
    let newYear = parseInt(selectedYear);
    if (newMonth > 12) {
      newMonth = 1;
      newYear++;
    } else if (newMonth < 1) {
      newMonth = 12;
      newYear--;
    }
    if (newYear >= 2025 && newYear <= 2036) {
      setSelectedMonth(String(newMonth).padStart(2, '0'));
      setSelectedYear(String(newYear));
    }
  };

  const clientsWithStatus = clients && revenues ? clients.map(client => ({
    client,
    status: getClientPaymentStatus(client, revenues, viewMode === 'monthly' ? selectedMonthStr : null)
  })) : [];

  const filteredClients = clientsWithStatus.filter(({ client, status }) => {
    if (viewMode === 'monthly' && !status.hasMonthData) return false;
    
    if (paymentFilter === "paid" && status.cumulativeUnpaid > 0) return false;
    if (paymentFilter === "unpaid" && status.cumulativeUnpaid <= 0) return false;
    if (paymentFilter === "overdue" && !status.hasOverdue) return false;
    
    if (statusFilter !== "all" && status.statusLabel !== statusFilter) return false;

    if (searchQuery && !client.companyName.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    
    return true;
  });

  const sortedClients = [...filteredClients].sort((a, b) => {
    if (!sortConfig.order) return 0;
    
    let valA: any;
    let valB: any;

    switch (sortConfig.key) {
      case 'company':
        valA = a.client.companyName.toLowerCase();
        valB = b.client.companyName.toLowerCase();
        break;
      case 'monthAmount':
        valA = a.status.monthTotal;
        valB = b.status.monthTotal;
        break;
      case 'expectedPayDate':
        const getDueDate = (month: string, term: number) => {
          const monthEnd = getMonthEndDate(month);
          const dueDate = new Date(monthEnd);
          dueDate.setDate(dueDate.getDate() + term);
          return dueDate.getTime();
        };
        valA = getDueDate(selectedMonthStr, a.client.paymentTermDays || 30);
        valB = getDueDate(selectedMonthStr, b.client.paymentTermDays || 30);
        break;
      case 'cumulativeUnpaid':
        valA = a.status.cumulativeUnpaid;
        valB = b.status.cumulativeUnpaid;
        break;
      case 'threshold':
        valA = parseFloat(a.client.minimumThreshold);
        valB = parseFloat(b.client.minimumThreshold);
        break;
      case 'status':
        valA = a.status.statusLabel;
        valB = b.status.statusLabel;
        break;
      case 'monthStatus':
        valA = a.status.allMonthPaid ? 2 : (a.status.monthUnpaid > 0 ? 1 : 0);
        valB = b.status.allMonthPaid ? 2 : (b.status.monthUnpaid > 0 ? 1 : 0);
        break;
      case 'invoice':
        valA = a.status.monthInvoicesReceived ? 1 : 0;
        valB = b.status.monthInvoicesReceived ? 1 : 0;
        break;
      default:
        return 0;
    }

    if (valA < valB) return sortConfig.order === 'asc' ? -1 : 1;
    if (valA > valB) return sortConfig.order === 'asc' ? 1 : -1;
    return 0;
  });

  const handleSort = (key: string) => {
    setSortConfig(current => ({
      key,
      order: current.key === key && current.order === 'desc' ? 'asc' : 'desc'
    }));
  };

  const SortIndicator = ({ columnKey }: { columnKey: string }) => (
    <div className="flex flex-col ml-1">
      <span className={`text-[10px] leading-none ${sortConfig.key === columnKey && sortConfig.order === 'asc' ? 'text-primary' : 'text-muted-foreground'}`}>▲</span>
      <span className={`text-[10px] leading-none ${sortConfig.key === columnKey && sortConfig.order === 'desc' ? 'text-primary' : 'text-muted-foreground'}`}>▼</span>
    </div>
  );

  const totalStats = clients && revenues ? {
    totalClients: clients.length,
    totalRevenueUSD: revenues.filter(r => {
      const c = clients.find(cl => cl.id === r.clientId);
      return c?.currency === "USD" || !c?.currency;
    }).reduce((sum, r) => sum + parseFloat(r.amount), 0),
    totalRevenueEUR: revenues.filter(r => {
      const c = clients.find(cl => cl.id === r.clientId);
      return c?.currency === "EUR";
    }).reduce((sum, r) => sum + parseFloat(r.amount), 0),
    totalUnpaidUSD: revenues.filter(r => !r.isPaid && (clients.find(cl => cl.id === r.clientId)?.currency === "USD" || !clients.find(cl => cl.id === r.clientId)?.currency)).reduce((sum, r) => sum + parseFloat(r.amount), 0),
    totalUnpaidEUR: revenues.filter(r => !r.isPaid && clients.find(cl => cl.id === r.clientId)?.currency === "EUR").reduce((sum, r) => sum + parseFloat(r.amount), 0),
    readyToPay: clientsWithStatus.filter(c => c.status.statusLabel === "Ready to Pay").length,
    readyToPayTotalUSD: clientsWithStatus.filter(c => c.status.statusLabel === "Ready to Pay" && (c.client.currency === "USD" || !c.client.currency)).reduce((sum, c) => sum + c.status.readyToPayAmount, 0),
    readyToPayTotalEUR: clientsWithStatus.filter(c => c.status.statusLabel === "Ready to Pay" && c.client.currency === "EUR").reduce((sum, c) => sum + c.status.readyToPayAmount, 0)
  } : null;

  const monthlyStats = viewMode === 'monthly' && clients && revenues ? {
    totalClients: clientsWithStatus.filter(c => c.status.hasMonthData).length,
    monthRevenueUSD: clientsWithStatus.filter(c => c.client.currency === "USD" || !c.client.currency).reduce((sum, c) => sum + c.status.monthTotal, 0),
    monthRevenueEUR: clientsWithStatus.filter(c => c.client.currency === "EUR").reduce((sum, c) => sum + c.status.monthTotal, 0),
    monthPaidUSD: clientsWithStatus.filter(c => c.client.currency === "USD" || !c.client.currency).reduce((sum, c) => sum + c.status.monthPaid, 0),
    monthPaidEUR: clientsWithStatus.filter(c => c.client.currency === "EUR").reduce((sum, c) => sum + c.status.monthPaid, 0),
    monthUnpaidUSD: clientsWithStatus.filter(c => c.client.currency === "USD" || !c.client.currency).reduce((sum, c) => sum + c.status.monthUnpaid, 0),
    monthUnpaidEUR: clientsWithStatus.filter(c => c.client.currency === "EUR").reduce((sum, c) => sum + c.status.monthUnpaid, 0),
    readyToPay: clientsWithStatus.filter(c => c.status.statusLabel === "Ready to Pay" && c.status.hasMonthData).length
  } : null;

  if (isLoading) {
    return (
      <div className="p-6 space-y-6">
        <div className="grid gap-4 md:grid-cols-4">
          {[1,2,3,4].map(i => <Skeleton key={i} className="h-32" />)}
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold" data-testid="text-dashboard-title">Dashboard</h1>
          <p className="text-muted-foreground">
            {viewMode === 'total' ? 'Total payment overview' : `Payments for ${selectedMonthLabel}`}
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex gap-2">
            <Button 
              variant={viewMode === 'total' ? 'default' : 'outline'} 
              onClick={() => setViewMode('total')}
              data-testid="button-view-total"
            >
              Total View
            </Button>
            <Button 
              variant={viewMode === 'monthly' ? 'default' : 'outline'} 
              onClick={() => setViewMode('monthly')}
              data-testid="button-view-monthly"
            >
              Monthly View
            </Button>
          </div>
          {viewMode === 'monthly' && (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" onClick={() => navigateMonth(-1)} data-testid="button-prev-month">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="flex gap-2">
                <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                  <SelectTrigger className="w-32" data-testid="select-month" lang="en-US">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {getMonthOptions().map(m => (
                      <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={selectedYear} onValueChange={setSelectedYear}>
                  <SelectTrigger className="w-24" data-testid="select-year">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {getYearOptions().map(y => (
                      <SelectItem key={y} value={y}>{y}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button variant="outline" size="icon" onClick={() => navigateMonth(1)} data-testid="button-next-month">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      </div>

      {viewMode === 'total' ? (
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Active Clients</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold" data-testid="text-total-clients">{totalStats?.totalClients}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Revenue</CardTitle>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent className="space-y-1">
              <div className="text-2xl font-bold" data-testid="text-total-revenue">
                ${totalStats?.totalRevenueUSD.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
              <div className="text-2xl font-bold" data-testid="text-total-revenue-eur">
                €{totalStats?.totalRevenueEUR.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Unpaid</CardTitle>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent className="space-y-1">
              <div className="text-2xl font-bold" data-testid="text-total-unpaid">
                ${totalStats?.totalUnpaidUSD.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
              <div className="text-2xl font-bold" data-testid="text-total-unpaid-eur">
                €{totalStats?.totalUnpaidEUR.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Ready to Pay</CardTitle>
              <CheckCircle className="h-4 w-4 text-green-500" />
            </CardHeader>
            <CardContent className="space-y-1">
              <div className="text-2xl font-bold text-green-600" data-testid="text-ready-to-pay">{totalStats?.readyToPay}</div>
              <p className="text-xs text-muted-foreground">
                ${totalStats?.readyToPayTotalUSD.toLocaleString('en-US', { minimumFractionDigits: 2 })} total USD
              </p>
              <p className="text-xs text-muted-foreground">
                €{totalStats?.readyToPayTotalEUR.toLocaleString('en-US', { minimumFractionDigits: 2 })} total EUR
              </p>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Clients with Data</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold" data-testid="text-month-clients">{monthlyStats?.totalClients}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">{selectedMonthLabel} Revenue</CardTitle>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent className="space-y-1">
              <div className="text-2xl font-bold" data-testid="text-month-revenue">
                ${monthlyStats?.monthRevenueUSD.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
              <div className="text-2xl font-bold" data-testid="text-month-revenue-eur">
                €{monthlyStats?.monthRevenueEUR.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Month Unpaid</CardTitle>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent className="space-y-1">
              <div className="text-2xl font-bold" data-testid="text-month-unpaid">
                ${monthlyStats?.monthUnpaidUSD.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
              <div className="text-2xl font-bold" data-testid="text-month-unpaid-eur">
                €{monthlyStats?.monthUnpaidEUR.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-muted-foreground mt-1 font-medium">
                Paid: ${monthlyStats?.monthPaidUSD.toLocaleString('en-US', { minimumFractionDigits: 2 })} / €{monthlyStats?.monthPaidEUR.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Ready to Pay</CardTitle>
              <CheckCircle className="h-4 w-4 text-green-500" />
            </CardHeader>
            <CardContent className="space-y-1">
              <div className="text-2xl font-bold text-green-600" data-testid="text-month-ready">{monthlyStats?.readyToPay}</div>
              <p className="text-xs text-muted-foreground">
                ${monthlyStats && clients && revenues ? clientsWithStatus.filter(c => c.status.statusLabel === "Ready to Pay" && c.status.hasMonthData && (c.client.currency === "USD" || !c.client.currency)).reduce((sum, c) => sum + (c.status.readyToPayAmount || 0), 0).toLocaleString('en-US', { minimumFractionDigits: 2 }) : '0.00'} total USD
              </p>
              <p className="text-xs text-muted-foreground">
                €{monthlyStats && clients && revenues ? clientsWithStatus.filter(c => c.status.statusLabel === "Ready to Pay" && c.status.hasMonthData && c.client.currency === "EUR").reduce((sum, c) => sum + (c.status.readyToPayAmount || 0), 0).toLocaleString('en-US', { minimumFractionDigits: 2 }) : '0.00'} total EUR
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-4">
            <div className="flex flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <CardTitle>
                  {viewMode === 'total' ? 'All Clients Payment Status' : `Payments for ${selectedMonthLabel}`}
                </CardTitle>
                <Badge variant="secondary" className="h-6">
                  {filteredClients.length} clients
                </Badge>
              </div>
              <div className="flex items-center gap-4">
                <div className="relative w-64">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search company..."
                    className="pl-8 h-9"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    data-testid="input-search-company"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Select value={paymentFilter} onValueChange={setPaymentFilter}>
                    <SelectTrigger className="w-36">
                      <SelectValue placeholder="Paid/Unpaid" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Payments</SelectItem>
                      <SelectItem value="paid">Paid Only</SelectItem>
                      <SelectItem value="unpaid">Unpaid Only</SelectItem>
                      <SelectItem value="overdue">Payment Due</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2">
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="w-40" data-testid="select-status-filter">
                      <SelectValue placeholder="Filter by Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Statuses</SelectItem>
                      <SelectItem value="Ready to Pay">Ready to Pay</SelectItem>
                      <SelectItem value="Threshold Met">Threshold Met</SelectItem>
                      <SelectItem value="Accumulating">Accumulating</SelectItem>
                      <SelectItem value="Paid">Paid</SelectItem>
                      <SelectItem value="No Balance">No Balance</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {(statusFilter !== "all" || paymentFilter !== "all" || searchQuery) && (
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    onClick={() => { setStatusFilter("all"); setPaymentFilter("all"); setSearchQuery(""); }}
                    className="h-8 px-2 lg:px-3"
                  >
                    Reset
                    <FilterX className="ml-2 h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead 
                  className="cursor-pointer hover:bg-muted/50 transition-colors"
                  onClick={() => handleSort('company')}
                >
                  <div className="flex items-center gap-1">
                    Company
                    <SortIndicator columnKey="company" />
                  </div>
                </TableHead>
                {viewMode === 'monthly' && (
                  <>
                    <TableHead 
                      className="text-right cursor-pointer hover:bg-muted/50 transition-colors"
                      onClick={() => handleSort('monthAmount')}
                    >
                      <div className="flex items-center justify-end gap-1">
                        {selectedMonthLabel}
                        <SortIndicator columnKey="monthAmount" />
                      </div>
                    </TableHead>
                    <TableHead 
                      className="cursor-pointer hover:bg-muted/50 transition-colors"
                      onClick={() => handleSort('expectedPayDate')}
                    >
                      <div className="flex items-center gap-1">
                        Expected Pay Date
                        <SortIndicator columnKey="expectedPayDate" />
                      </div>
                    </TableHead>
                    <TableHead 
                      className="cursor-pointer hover:bg-muted/50 transition-colors"
                      onClick={() => handleSort('monthStatus')}
                    >
                      <div className="flex items-center gap-1">
                        Month Status
                        <SortIndicator columnKey="monthStatus" />
                      </div>
                    </TableHead>
                    <TableHead 
                      className="cursor-pointer hover:bg-muted/50 transition-colors"
                      onClick={() => handleSort('invoice')}
                    >
                      <div className="flex items-center gap-1">
                        Invoice
                        <SortIndicator columnKey="invoice" />
                      </div>
                    </TableHead>
                  </>
                )}
                <TableHead 
                  className="text-right cursor-pointer hover:bg-muted/50 transition-colors"
                  onClick={() => handleSort('cumulativeUnpaid')}
                  data-testid="column-cumulative-unpaid"
                >
                  <div className="flex items-center justify-end gap-1">
                    Cumulative Unpaid
                    <SortIndicator columnKey="cumulativeUnpaid" />
                  </div>
                </TableHead>
                <TableHead 
                  className="text-right cursor-pointer hover:bg-muted/50 transition-colors"
                  onClick={() => handleSort('threshold')}
                >
                  <div className="flex items-center justify-end gap-1">
                    Payment Threshold
                    <SortIndicator columnKey="threshold" />
                  </div>
                </TableHead>
                <TableHead 
                  className="cursor-pointer hover:bg-muted/50 transition-colors"
                  onClick={() => handleSort('status')}
                >
                  <div className="flex items-center gap-1">
                    Payment Status
                    <SortIndicator columnKey="status" />
                  </div>
                </TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedClients.map(({ client, status }) => (
                <TableRow key={client.id} data-testid={`row-client-${client.id}`}>
                  <TableCell className="font-medium flex items-center gap-2">
                    {client.companyName}
                    {status.hasOverdue && (
                      <div className="h-2 w-2 rounded-full bg-red-600 animate-pulse" title="Overdue payments" />
                    )}
                  </TableCell>
                  {viewMode === 'monthly' && (
                    <>
                      <TableCell className="text-right">
                    {client.currency === "EUR" ? "€" : "$"}{status.monthTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </TableCell>
                      <TableCell>
                        {(() => {
                          const monthEnd = getMonthEndDate(selectedMonthStr);
                          const expectedDate = new Date(monthEnd);
                          expectedDate.setDate(expectedDate.getDate() + (client.paymentTermDays || 30));
                          return format(expectedDate, 'MMM d, yyyy');
                        })()}
                      </TableCell>
                      <TableCell>
                        {status.allMonthPaid ? (
                          <Badge className="bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-100">
                            Paid
                          </Badge>
                        ) : status.monthUnpaid > 0 ? (
                          <Badge className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-100">
                            Unpaid: {client.currency === "EUR" ? "€" : "$"}{status.monthUnpaid.toFixed(2)}
                          </Badge>
                        ) : (
                          <Badge variant="outline">-</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        {status.monthInvoicesReceived ? (
                          <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100">
                            Received
                          </Badge>
                        ) : (
                          <Badge className="bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100">
                            Not Received
                          </Badge>
                        )}
                      </TableCell>
                    </>
                  )}
                  <TableCell className="text-right">
                    {client.currency === "EUR" ? "€" : "$"}{status.cumulativeUnpaid.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </TableCell>
                  <TableCell className="text-right">
                    {client.currency === "EUR" ? "€" : "$"}{parseFloat(client.minimumThreshold).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </TableCell>
                  <TableCell>
                    {status.statusLabel === "Ready to Pay" ? (
                      <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100">
                        Ready to Pay
                      </Badge>
                    ) : status.statusLabel === "Threshold Met" ? (
                      <div className="flex flex-col gap-1">
                        <Badge variant="secondary">Threshold Met</Badge>
                        {status.statusReason && (
                          <span className="text-xs text-muted-foreground">{status.statusReason}</span>
                        )}
                      </div>
                    ) : status.statusLabel === "Accumulating" ? (
                      <Badge className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-100">
                        Accumulating
                      </Badge>
                    ) : status.statusLabel === "Paid" ? (
                      <Badge className="bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-100">
                        Paid
                      </Badge>
                    ) : (
                      <Badge variant="outline">No Balance</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <Button variant="ghost" size="sm" asChild data-testid={`button-view-client-${client.id}`}>
                      <Link href={`/clients/${client.id}`}>View</Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
