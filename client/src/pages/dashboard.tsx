import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DollarSign, Users, Clock, CheckCircle, AlertCircle } from "lucide-react";
import { Link } from "wouter";
import type { Client, Revenue } from "@shared/schema";

function getClientStatus(client: Client, revenues: Revenue[]) {
  const clientRevenues = revenues.filter(r => r.clientId === client.id && !r.isPaid);
  const unpaidBalance = clientRevenues.reduce((sum, r) => sum + parseFloat(r.amount), 0);
  const threshold = parseFloat(client.minimumThreshold);
  
  const readyToPay = clientRevenues.filter(r => {
    if (!r.invoiceReceived) return false;
    const createdAt = new Date(r.createdAt!);
    const daysElapsed = Math.floor((Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24));
    return daysElapsed >= (client.paymentTermDays || 30);
  });

  return {
    unpaidBalance,
    thresholdMet: unpaidBalance >= threshold,
    readyToPayCount: readyToPay.length,
    pendingCount: clientRevenues.length - readyToPay.length
  };
}

export default function DashboardPage() {
  const { data: clients, isLoading: clientsLoading } = useQuery<Client[]>({
    queryKey: ['/api/clients'],
  });

  const { data: revenues, isLoading: revenuesLoading } = useQuery<Revenue[]>({
    queryKey: ['/api/revenues'],
  });

  const isLoading = clientsLoading || revenuesLoading;

  const stats = clients && revenues ? {
    totalClients: clients.length,
    activeClients: clients.filter(c => c.isActive).length,
    totalUnpaid: revenues.filter(r => !r.isPaid).reduce((sum, r) => sum + parseFloat(r.amount), 0),
    readyToPay: clients.filter(c => {
      const status = getClientStatus(c, revenues);
      return status.readyToPayCount > 0 && status.thresholdMet;
    }).length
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
      <div>
        <h1 className="text-2xl font-bold" data-testid="text-dashboard-title">Dashboard</h1>
        <p className="text-muted-foreground">Overview of your client payments</p>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Clients</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-total-clients">{stats?.totalClients}</div>
            <p className="text-xs text-muted-foreground">{stats?.activeClients} active</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Unpaid</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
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
            <p className="text-xs text-muted-foreground">clients ready for payment</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-pending">
              {clients && revenues ? clients.length - (stats?.readyToPay || 0) : 0}
            </div>
            <p className="text-xs text-muted-foreground">awaiting threshold or term</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Client Overview</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Company</TableHead>
                <TableHead>Network</TableHead>
                <TableHead className="text-right">Unpaid Balance</TableHead>
                <TableHead className="text-right">Threshold</TableHead>
                <TableHead>Payment Term</TableHead>
                <TableHead>Status</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {clients?.map(client => {
                const status = revenues ? getClientStatus(client, revenues) : null;
                return (
                  <TableRow key={client.id} data-testid={`row-client-${client.id}`}>
                    <TableCell className="font-medium">{client.companyName}</TableCell>
                    <TableCell>{client.networkName || '-'}</TableCell>
                    <TableCell className="text-right">
                      ${status?.unpaidBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </TableCell>
                    <TableCell className="text-right">
                      ${parseFloat(client.minimumThreshold).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </TableCell>
                    <TableCell>{client.paymentTermDays || 30} days</TableCell>
                    <TableCell>
                      {status?.readyToPayCount && status.thresholdMet ? (
                        <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100">
                          Ready to Pay
                        </Badge>
                      ) : status?.thresholdMet ? (
                        <Badge variant="secondary">Threshold Met</Badge>
                      ) : status?.unpaidBalance ? (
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
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
