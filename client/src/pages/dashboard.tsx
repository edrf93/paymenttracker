import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DollarSign, Users, Clock, CheckCircle, ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "wouter";
import type { Client, Revenue } from "@shared/schema";

function getMonthOptions() {
  const months = [];
  for (let i = 1; i <= 12; i++) {
    months.push({
      value: String(i).padStart(2, '0'),
      label: new Date(2024, i - 1, 1).toLocaleString('default', { month: 'long' })
    });
  }
  return months;
}

function getYearOptions() {
  const years = [];
  for (let y = 2026; y <= 2036; y++) {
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

function getClientPaymentStatus(client: Client, revenues: Revenue[], selectedMonth: string | null) {
  const clientRevenues = revenues.filter(r => r.clientId === client.id);
  const unpaidRevenues = clientRevenues.filter(r => !r.isPaid);
  const unpaidBalance = unpaidRevenues.reduce((sum, r) => sum + parseFloat(r.amount), 0);
  const threshold = parseFloat(client.minimumThreshold);
  
  const eligibleRevenues = unpaidRevenues.filter(r => {
    if (!r.invoiceReceived) return false;
    return isPaymentTermElapsed(r.month, client.paymentTermDays || 30);
  });
  
  const eligibleAmount = eligibleRevenues.reduce((sum, r) => sum + parseFloat(r.amount), 0);
  const thresholdMetByEligible = eligibleAmount >= threshold;
  const isReadyToPay = eligibleRevenues.length > 0 && thresholdMetByEligible;

  if (selectedMonth) {
    const monthRevenues = clientRevenues.filter(r => r.month === selectedMonth);
    const monthTotal = monthRevenues.reduce((sum, r) => sum + parseFloat(r.amount), 0);
    const monthPaid = monthRevenues.filter(r => r.isPaid).reduce((sum, r) => sum + parseFloat(r.amount), 0);
    const monthUnpaid = monthTotal - monthPaid;
    const hasMonthData = monthRevenues.length > 0;
    const allMonthPaid = monthRevenues.length > 0 && monthRevenues.every(r => r.isPaid);
    
    const hasMonthEligible = monthRevenues.some(r => {
      if (r.isPaid || !r.invoiceReceived) return false;
      return isPaymentTermElapsed(r.month, client.paymentTermDays || 30);
    });
    const monthReadyToPay = hasMonthEligible && thresholdMetByEligible;

    return {
      monthTotal,
      monthPaid,
      monthUnpaid,
      cumulativeUnpaid: unpaidBalance,
      thresholdMet: unpaidBalance >= threshold,
      isReadyToPay: monthReadyToPay,
      readyToPayAmount: eligibleAmount,
      hasMonthData,
      allMonthPaid
    };
  }

  return {
    monthTotal: 0,
    monthPaid: 0,
    monthUnpaid: 0,
    cumulativeUnpaid: unpaidBalance,
    thresholdMet: unpaidBalance >= threshold,
    isReadyToPay,
    readyToPayAmount: eligibleAmount,
    hasMonthData: false,
    allMonthPaid: false
  };
}

export default function DashboardPage() {
  const [viewMode, setViewMode] = useState<'total' | 'monthly'>('total');
  const [selectedMonth, setSelectedMonth] = useState('01');
  const [selectedYear, setSelectedYear] = useState('2026');
  
  const selectedMonthStr = `${selectedYear}-${selectedMonth}`;
  const selectedMonthLabel = new Date(parseInt(selectedYear), parseInt(selectedMonth) - 1, 1)
    .toLocaleString('default', { month: 'long', year: 'numeric' });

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
    if (newYear >= 2026 && newYear <= 2036) {
      setSelectedMonth(String(newMonth).padStart(2, '0'));
      setSelectedYear(String(newYear));
    }
  };

  const clientsWithStatus = clients && revenues ? clients.map(client => ({
    client,
    status: getClientPaymentStatus(client, revenues, viewMode === 'monthly' ? selectedMonthStr : null)
  })) : [];

  const totalStats = clients && revenues ? {
    totalClients: clients.length,
    totalRevenue: revenues.reduce((sum, r) => sum + parseFloat(r.amount), 0),
    totalUnpaid: revenues.filter(r => !r.isPaid).reduce((sum, r) => sum + parseFloat(r.amount), 0),
    totalPaid: revenues.filter(r => r.isPaid).reduce((sum, r) => sum + parseFloat(r.amount), 0),
    readyToPay: clientsWithStatus.filter(c => c.status.isReadyToPay).length,
    readyToPayTotal: clientsWithStatus.reduce((sum, c) => c.status.isReadyToPay ? sum + c.status.readyToPayAmount : sum, 0)
  } : null;

  const monthlyStats = viewMode === 'monthly' && clients && revenues ? {
    totalClients: clientsWithStatus.filter(c => c.status.hasMonthData).length,
    monthRevenue: clientsWithStatus.reduce((sum, c) => sum + c.status.monthTotal, 0),
    monthPaid: clientsWithStatus.reduce((sum, c) => sum + c.status.monthPaid, 0),
    monthUnpaid: clientsWithStatus.reduce((sum, c) => sum + c.status.monthUnpaid, 0),
    readyToPay: clientsWithStatus.filter(c => c.status.isReadyToPay && c.status.hasMonthData).length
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
                  <SelectTrigger className="w-32" data-testid="select-month">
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
            <CardContent>
              <div className="text-2xl font-bold" data-testid="text-total-revenue">
                ${totalStats?.totalRevenue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Unpaid</CardTitle>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold" data-testid="text-total-unpaid">
                ${totalStats?.totalUnpaid.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Ready to Pay</CardTitle>
              <CheckCircle className="h-4 w-4 text-green-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600" data-testid="text-ready-to-pay">{totalStats?.readyToPay}</div>
              <p className="text-xs text-muted-foreground">
                ${totalStats?.readyToPayTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })} total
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
            <CardContent>
              <div className="text-2xl font-bold" data-testid="text-month-revenue">
                ${monthlyStats?.monthRevenue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Month Unpaid</CardTitle>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold" data-testid="text-month-unpaid">
                ${monthlyStats?.monthUnpaid.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-muted-foreground">
                Paid: ${monthlyStats?.monthPaid.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Ready to Pay</CardTitle>
              <CheckCircle className="h-4 w-4 text-green-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600" data-testid="text-month-ready">{monthlyStats?.readyToPay}</div>
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            {viewMode === 'total' ? 'All Clients Payment Status' : `Payments for ${selectedMonthLabel}`}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Company</TableHead>
                <TableHead>Network</TableHead>
                {viewMode === 'monthly' && (
                  <>
                    <TableHead className="text-right">{selectedMonthLabel}</TableHead>
                    <TableHead>Month Status</TableHead>
                  </>
                )}
                <TableHead className="text-right">Cumulative Unpaid</TableHead>
                <TableHead className="text-right">Threshold</TableHead>
                <TableHead>Payment Status</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {clientsWithStatus
                .filter(({ status }) => viewMode === 'total' || status.hasMonthData)
                .map(({ client, status }) => (
                <TableRow key={client.id} data-testid={`row-client-${client.id}`}>
                  <TableCell className="font-medium">{client.companyName}</TableCell>
                  <TableCell>{client.networkName || '-'}</TableCell>
                  {viewMode === 'monthly' && (
                    <>
                      <TableCell className="text-right">
                        ${status.monthTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell>
                        {status.allMonthPaid ? (
                          <Badge className="bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-100">
                            Paid
                          </Badge>
                        ) : status.monthUnpaid > 0 ? (
                          <Badge className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-100">
                            Unpaid: ${status.monthUnpaid.toFixed(2)}
                          </Badge>
                        ) : (
                          <Badge variant="outline">-</Badge>
                        )}
                      </TableCell>
                    </>
                  )}
                  <TableCell className="text-right">
                    ${status.cumulativeUnpaid.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </TableCell>
                  <TableCell className="text-right">
                    ${parseFloat(client.minimumThreshold).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </TableCell>
                  <TableCell>
                    {status.isReadyToPay ? (
                      <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100">
                        Ready to Pay
                      </Badge>
                    ) : status.thresholdMet ? (
                      <Badge variant="secondary">Threshold Met</Badge>
                    ) : status.cumulativeUnpaid > 0 ? (
                      <Badge className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-100">
                        Accumulating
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
