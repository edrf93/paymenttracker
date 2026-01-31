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
  const currentYear = new Date().getFullYear();
  const years = [];
  for (let y = currentYear - 3; y <= currentYear + 1; y++) {
    years.push(String(y));
  }
  return years;
}

function getClientPaymentStatus(client: Client, revenues: Revenue[], selectedMonth: string) {
  const clientRevenues = revenues.filter(r => r.clientId === client.id && !r.isPaid);
  const unpaidBalance = clientRevenues.reduce((sum, r) => sum + parseFloat(r.amount), 0);
  const threshold = parseFloat(client.minimumThreshold);
  
  const monthRevenues = revenues.filter(r => r.clientId === client.id && r.month === selectedMonth);
  const monthTotal = monthRevenues.reduce((sum, r) => sum + parseFloat(r.amount), 0);
  const monthPaid = monthRevenues.filter(r => r.isPaid).reduce((sum, r) => sum + parseFloat(r.amount), 0);
  const monthUnpaid = monthTotal - monthPaid;
  
  const eligibleRevenues = clientRevenues.filter(r => {
    if (!r.invoiceReceived) return false;
    const createdAt = new Date(r.createdAt!);
    const daysElapsed = Math.floor((Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24));
    return daysElapsed >= (client.paymentTermDays || 30);
  });
  
  const eligibleAmount = eligibleRevenues.reduce((sum, r) => sum + parseFloat(r.amount), 0);
  const thresholdMetByEligible = eligibleAmount >= threshold;
  const isReadyToPay = eligibleRevenues.length > 0 && thresholdMetByEligible;

  return {
    monthTotal,
    monthPaid,
    monthUnpaid,
    cumulativeUnpaid: unpaidBalance,
    thresholdMet: unpaidBalance >= threshold,
    isReadyToPay,
    readyToPayAmount: eligibleAmount,
    hasMonthData: monthRevenues.length > 0
  };
}

export default function DashboardPage() {
  const currentDate = new Date();
  const [selectedMonth, setSelectedMonth] = useState(String(currentDate.getMonth() + 1).padStart(2, '0'));
  const [selectedYear, setSelectedYear] = useState(String(currentDate.getFullYear()));
  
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
    setSelectedMonth(String(newMonth).padStart(2, '0'));
    setSelectedYear(String(newYear));
  };

  const clientsWithStatus = clients && revenues ? clients.map(client => ({
    client,
    status: getClientPaymentStatus(client, revenues, selectedMonthStr)
  })) : [];

  const stats = clientsWithStatus ? {
    totalClients: clientsWithStatus.length,
    totalMonthRevenue: clientsWithStatus.reduce((sum, c) => sum + c.status.monthTotal, 0),
    totalUnpaid: clientsWithStatus.reduce((sum, c) => sum + c.status.cumulativeUnpaid, 0),
    readyToPay: clientsWithStatus.filter(c => c.status.isReadyToPay).length,
    readyToPayTotal: clientsWithStatus.reduce((sum, c) => c.status.isReadyToPay ? sum + c.status.readyToPayAmount : sum, 0)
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
          <p className="text-muted-foreground">Monthly payment overview</p>
        </div>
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
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Clients</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-total-clients">{stats?.totalClients}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{selectedMonthLabel} Revenue</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-month-revenue">
              ${stats?.totalMonthRevenue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Unpaid (Cumulative)</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-total-unpaid">
              ${stats?.totalUnpaid.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Ready to Pay</CardTitle>
            <CheckCircle className="h-4 w-4 text-green-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600" data-testid="text-ready-to-pay">{stats?.readyToPay}</div>
            <p className="text-xs text-muted-foreground">
              ${stats?.readyToPayTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })} total
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Payments for {selectedMonthLabel}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Company</TableHead>
                <TableHead>Network</TableHead>
                <TableHead className="text-right">{selectedMonthLabel}</TableHead>
                <TableHead className="text-right">Cumulative Unpaid</TableHead>
                <TableHead className="text-right">Threshold</TableHead>
                <TableHead>Status</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {clientsWithStatus.map(({ client, status }) => (
                <TableRow key={client.id} data-testid={`row-client-${client.id}`}>
                  <TableCell className="font-medium">{client.companyName}</TableCell>
                  <TableCell>{client.networkName || '-'}</TableCell>
                  <TableCell className="text-right">
                    {status.hasMonthData ? (
                      <span>${status.monthTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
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
