import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { Plus, Search, Filter } from "lucide-react";
import { Link } from "wouter";
import type { Client, Revenue, InsertClient } from "@shared/schema";
import { useForm } from "react-hook-form";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";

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
type PaymentFilter = 'all' | 'paid' | 'unpaid' | 'ready' | 'overdue';
type InvoiceFilter = 'all' | 'received' | 'missing';

export default function ClientsPage() {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [filterMonth, setFilterMonth] = useState<string>("");
  const [filterYear, setFilterYear] = useState<string>("");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');
  const [invoiceFilter, setInvoiceFilter] = useState<InvoiceFilter>('all');
  const { toast } = useToast();

  const { data: clients, isLoading: clientsLoading } = useQuery<Client[]>({
    queryKey: ['/api/clients'],
  });

  const { data: revenues, isLoading: revenuesLoading } = useQuery<Revenue[]>({
    queryKey: ['/api/revenues'],
  });

  const isLoading = clientsLoading || revenuesLoading;

  const form = useForm<InsertClient>({
    defaultValues: {
      companyName: "",
      networkName: "",
      companyAddress: "",
      taxNo: "",
      networkStatus: "active",
      legalCompanyName: "",
      nameOnBankAccount: "",
      bankName: "",
      swiftCode: "",
      ibanAccountNo: "",
      contactEmail: "",
      currency: "USD",
      paymentTermDays: 30,
      minimumThreshold: "100.00",
      isActive: true,
    }
  });

  const createMutation = useMutation({
    mutationFn: async (data: InsertClient) => {
      return await apiRequest('POST', '/api/clients', data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/clients'] });
      setOpen(false);
      form.reset();
      toast({ title: "Client created successfully" });
    },
    onError: () => {
      toast({ title: "Failed to create client", variant: "destructive" });
    }
  });

  const getClientPaymentInfo = (client: Client) => {
    if (!revenues) return { hasRevenue: false, isPaid: false, isReady: false, hasInvoice: false, isOverdue: false };
    
    const hasMonthFilter = filterMonth && filterYear;
    const selectedMonthStr = hasMonthFilter ? `${filterYear}-${filterMonth}` : null;
    const clientRevenues = revenues.filter(r => r.clientId === client.id);
    const unpaidRevenuesTotal = clientRevenues.filter(r => !r.isPaid);
    const unpaidBalance = unpaidRevenuesTotal.reduce((sum, r) => sum + parseFloat(r.amount), 0);
    const threshold = parseFloat(client.minimumThreshold);

    // Client-level overdue: any unpaid revenue with term elapsed + threshold met
    const isOverdue = unpaidRevenuesTotal.some(r => {
      return isPaymentTermElapsed(r.month, client.paymentTermDays || 30) && unpaidBalance >= threshold;
    });
    
    if (hasMonthFilter && selectedMonthStr) {
      // MONTHLY VIEW: status based only on that specific month's conditions
      const monthRevenues = clientRevenues.filter(r => r.month === selectedMonthStr);
      if (monthRevenues.length === 0) return { hasRevenue: false, isPaid: false, isReady: false, hasInvoice: false, isOverdue: false };
      
      const allMonthPaid = monthRevenues.every(r => r.isPaid);
      const anyMonthUnpaid = monthRevenues.some(r => !r.isPaid);
      const allMonthHaveInvoice = monthRevenues.every(r => r.invoiceReceived);
      const anyMonthMissingInvoice = monthRevenues.some(r => !r.invoiceReceived);
      
      const monthUnpaidAmount = monthRevenues.filter(r => !r.isPaid).reduce((sum, r) => sum + parseFloat(r.amount), 0);
      const monthTermElapsed = isPaymentTermElapsed(selectedMonthStr, client.paymentTermDays || 30);
      const monthHasInvoice = monthRevenues.some(r => !r.isPaid && r.invoiceReceived);
      // Cumulative unpaid only counts selected month and earlier (not future months)
      const cumulativeUpToMonth = unpaidRevenuesTotal
        .filter(r => r.month <= selectedMonthStr)
        .reduce((sum, r) => sum + parseFloat(r.amount), 0);
      const cumulativeThresholdMet = cumulativeUpToMonth >= threshold;
      const isReady = monthHasInvoice && monthTermElapsed && cumulativeThresholdMet;
      
      const monthOverdue = anyMonthUnpaid && monthTermElapsed && cumulativeUpToMonth >= threshold;
      
      return { 
        hasRevenue: true, 
        isPaid: allMonthPaid, 
        isUnpaid: anyMonthUnpaid,
        isReady, 
        hasInvoice: allMonthHaveInvoice,
        missingInvoice: anyMonthMissingInvoice,
        isOverdue: monthOverdue
      };
    }
    
    // TOTAL VIEW: if any month is ready to pay, show ready
    const unpaidRevenues = clientRevenues.filter(r => !r.isPaid);
    const eligibleRevenues = unpaidRevenues.filter(r => {
      if (!r.invoiceReceived) return false;
      return isPaymentTermElapsed(r.month, client.paymentTermDays || 30);
    });
    const eligibleTotal = eligibleRevenues.reduce((sum, r) => sum + parseFloat(r.amount), 0);
    const isReady = eligibleRevenues.length > 0 && eligibleTotal >= threshold;
    const hasAnyInvoice = clientRevenues.some(r => r.invoiceReceived);
    const anyMissingInvoice = clientRevenues.some(r => !r.invoiceReceived);
    
    return { 
      hasRevenue: clientRevenues.length > 0, 
      isPaid: unpaidRevenues.length === 0 && clientRevenues.length > 0, 
      isUnpaid: unpaidRevenues.length > 0,
      isReady, 
      hasInvoice: hasAnyInvoice,
      missingInvoice: anyMissingInvoice,
      isOverdue
    };
  };

  const filteredClients = clients?.filter(c => {
    const matchesSearch = c.companyName.toLowerCase().includes(search.toLowerCase()) ||
      c.networkName?.toLowerCase().includes(search.toLowerCase());
    
    if (!matchesSearch) return false;
    
    const info = getClientPaymentInfo(c);
    
    if (filterMonth && filterYear && !info.hasRevenue) return false;
    
    if (paymentFilter === 'paid' && !info.isPaid) return false;
    if (paymentFilter === 'unpaid' && !info.isUnpaid) return false;
    if (paymentFilter === 'ready' && !info.isReady) return false;
    if (paymentFilter === 'overdue' && !info.isOverdue) return false;
    
    if (invoiceFilter === 'received' && !info.hasInvoice) return false;
    if (invoiceFilter === 'missing' && !info.missingInvoice) return false;
    
    return true;
  });

  const clearFilters = () => {
    setFilterMonth("");
    setFilterYear("");
    setPaymentFilter('all');
    setInvoiceFilter('all');
  };

  const hasActiveFilters = filterMonth || filterYear || paymentFilter !== 'all' || invoiceFilter !== 'all';

  if (isLoading) {
    return (
      <div className="p-6 space-y-6">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold" data-testid="text-clients-title">Clients</h1>
            <p className="text-muted-foreground">Manage your client companies</p>
          </div>
          <Badge variant="secondary" className="h-6">
            {filteredClients?.length || 0} clients
          </Badge>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button data-testid="button-add-client">
              <Plus className="h-4 w-4 mr-2" />
              Add Client
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Add New Client</DialogTitle>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit((data) => createMutation.mutate(data))} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="companyName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Company Name *</FormLabel>
                        <FormControl>
                          <Input {...field} data-testid="input-company-name" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="networkName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Network Name</FormLabel>
                        <FormControl>
                          <Input {...field} value={field.value || ""} data-testid="input-network-name" />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="legalCompanyName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Legal Company Name</FormLabel>
                        <FormControl>
                          <Input {...field} value={field.value || ""} />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="taxNo"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Tax No</FormLabel>
                        <FormControl>
                          <Input {...field} value={field.value || ""} />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="country"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Country</FormLabel>
                        <FormControl>
                          <Input {...field} value={field.value || ""} data-testid="input-country" />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="companyAddress"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Company Address</FormLabel>
                      <FormControl>
                        <Textarea {...field} value={field.value || ""} />
                      </FormControl>
                    </FormItem>
                  )}
                />

                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="networkStatus"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Network Status</FormLabel>
                        <Select onValueChange={field.onChange} defaultValue={field.value || "active"}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="active">Active</SelectItem>
                            <SelectItem value="passive">Passive</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="contactEmail"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Contact Email</FormLabel>
                        <FormControl>
                          <Input type="email" {...field} value={field.value || ""} />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>

                <div className="border-t pt-4">
                  <h3 className="font-medium mb-4">Bank Details</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="nameOnBankAccount"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Name on Bank Account</FormLabel>
                          <FormControl>
                            <Input {...field} value={field.value || ""} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="bankName"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Bank Name</FormLabel>
                          <FormControl>
                            <Input {...field} value={field.value || ""} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="swiftCode"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>SWIFT Code</FormLabel>
                          <FormControl>
                            <Input {...field} value={field.value || ""} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="ibanAccountNo"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>IBAN / Account No</FormLabel>
                          <FormControl>
                            <Input {...field} value={field.value || ""} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  </div>
                </div>

                <div className="border-t pt-4">
                  <h3 className="font-medium mb-4">Payment Settings</h3>
                  <div className="grid grid-cols-3 gap-4">
                    <FormField
                      control={form.control}
                      name="currency"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Currency</FormLabel>
                          <Select onValueChange={field.onChange} defaultValue={field.value || "USD"}>
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="USD">USD</SelectItem>
                              <SelectItem value="EUR">EUR</SelectItem>
                              <SelectItem value="GBP">GBP</SelectItem>
                              <SelectItem value="TRY">TRY</SelectItem>
                            </SelectContent>
                          </Select>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="paymentTermDays"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Payment Term (days)</FormLabel>
                          <Select onValueChange={(v) => field.onChange(parseInt(v))} defaultValue={String(field.value || 30)}>
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="30">30 days</SelectItem>
                              <SelectItem value="45">45 days</SelectItem>
                              <SelectItem value="60">60 days</SelectItem>
                            </SelectContent>
                          </Select>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="minimumThreshold"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Payment Threshold</FormLabel>
                          <FormControl>
                            <Input type="number" step="0.01" {...field} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-4">
                  <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={createMutation.isPending} data-testid="button-submit-client">
                    {createMutation.isPending ? "Creating..." : "Create Client"}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search clients..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-sm"
            data-testid="input-search-clients"
          />
        </div>
        <Button 
          variant={showFilters ? "default" : "outline"} 
          onClick={() => setShowFilters(!showFilters)}
          data-testid="button-toggle-filters"
        >
          <Filter className="h-4 w-4 mr-2" />
          Filters
          {hasActiveFilters && <Badge variant="secondary" className="ml-2">{
            [filterMonth && filterYear, paymentFilter !== 'all', invoiceFilter !== 'all'].filter(Boolean).length
          }</Badge>}
        </Button>
      </div>

      {showFilters && (
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-wrap items-end gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Month</label>
                <div className="flex gap-2">
                  <Select value={filterMonth || "all"} onValueChange={(v) => setFilterMonth(v === "all" ? "" : v)}>
                    <SelectTrigger className="w-32" data-testid="select-filter-month">
                      <SelectValue placeholder="Month" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All</SelectItem>
                      {getMonthOptions().map(m => (
                        <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={filterYear || "all"} onValueChange={(v) => setFilterYear(v === "all" ? "" : v)}>
                    <SelectTrigger className="w-24" data-testid="select-filter-year">
                      <SelectValue placeholder="Year" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All</SelectItem>
                      {getYearOptions().map(y => (
                        <SelectItem key={y} value={y}>{y}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Payment Status</label>
                <Select value={paymentFilter} onValueChange={(v) => setPaymentFilter(v as PaymentFilter)}>
                  <SelectTrigger className="w-40" data-testid="select-filter-payment">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="paid">Paid</SelectItem>
                    <SelectItem value="unpaid">Unpaid</SelectItem>
                    <SelectItem value="ready">Ready to Pay</SelectItem>
                    <SelectItem value="overdue">Payment Due</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Invoice Status</label>
                <Select value={invoiceFilter} onValueChange={(v) => setInvoiceFilter(v as InvoiceFilter)}>
                  <SelectTrigger className="w-40" data-testid="select-filter-invoice">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="received">Invoice Received</SelectItem>
                    <SelectItem value="missing">Invoice Missing</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {hasActiveFilters && (
                <Button variant="ghost" onClick={clearFilters} data-testid="button-clear-filters">
                  Clear Filters
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="pt-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Company</TableHead>
                <TableHead>Network</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Currency</TableHead>
                <TableHead>Payment Threshold</TableHead>
                <TableHead>Payment Term</TableHead>
                <TableHead>Status</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredClients?.map(client => (
                <TableRow key={client.id} data-testid={`row-client-${client.id}`}>
                  <TableCell className="font-medium flex items-center gap-2">
                    {client.companyName}
                    {getClientPaymentInfo(client).isOverdue && (
                      <div className="h-2 w-2 rounded-full bg-red-600 animate-pulse" title="Overdue payments" />
                    )}
                  </TableCell>
                  <TableCell>{client.networkName || '-'}</TableCell>
                  <TableCell>{client.contactEmail || '-'}</TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {client.currency === "EUR" ? "€" : (client.currency === "TRY" ? "₺" : (client.currency === "GBP" ? "£" : (client.currency || "$")))}
                    </Badge>
                  </TableCell>
                  <TableCell>{parseFloat(client.minimumThreshold).toLocaleString('en-US', { minimumFractionDigits: 2 })} {client.currency === "EUR" ? "€" : (client.currency === "TRY" ? "₺" : (client.currency === "GBP" ? "£" : "$"))}</TableCell>
                  <TableCell>{client.paymentTermDays || 30} days</TableCell>
                  <TableCell>
                    {client.networkStatus === 'active' ? (
                      <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100">Active</Badge>
                    ) : (
                      <Badge variant="secondary">Passive</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <Button variant="ghost" size="sm" asChild data-testid={`button-view-client-${client.id}`}>
                      <Link href={`/clients/${client.id}`}>View</Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {filteredClients?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                    No clients found matching your filters.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
