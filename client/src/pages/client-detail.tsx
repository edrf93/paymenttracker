import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useRoute, Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Plus, Upload, Download, Trash2, Pencil, Calendar } from "lucide-react";
import { useForm } from "react-hook-form";
import { Form, FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import type { Client, Revenue, InsertRevenue, InsertClient } from "@shared/schema";
import { format } from "date-fns";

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

function getDaysUntilDue(monthStr: string, paymentTermDays: number): number {
  const monthEnd = getMonthEndDate(monthStr);
  const dueDate = new Date(monthEnd);
  dueDate.setDate(dueDate.getDate() + paymentTermDays);
  const now = new Date();
  const diff = dueDate.getTime() - now.getTime();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

function getRevenueStatus(revenue: Revenue, paymentTermDays: number, thresholdMet: boolean) {
  if (revenue.isPaid) {
    const paidDateStr = revenue.paidDate ? format(new Date(revenue.paidDate), 'MMM d, yyyy') : '';
    return { 
      label: paidDateStr ? `Paid (${paidDateStr})` : "Paid", 
      color: "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-100",
      isOverdue: false
    };
  }
  
  const termElapsed = isPaymentTermElapsed(revenue.month, paymentTermDays);
  const daysUntilDue = getDaysUntilDue(revenue.month, paymentTermDays);
  // Invoice is only considered received if file actually exists
  const hasInvoice = revenue.invoiceReceived && revenue.invoiceFilePath;

  // Overdue: term elapsed + threshold met + unpaid (regardless of invoice status)
  if (termElapsed && thresholdMet) {
    if (!hasInvoice) {
      return { label: "Awaiting Invoice (Overdue)", color: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100", isOverdue: true };
    }
    return { label: "Overdue - Ready to Pay", color: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100", isOverdue: true };
  }
  
  if (!hasInvoice) {
    return { label: "Awaiting Invoice", color: "bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-100", isOverdue: false };
  }
  
  if (termElapsed && !thresholdMet) {
    return { label: "Below Threshold", color: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-100", isOverdue: false };
  }
  return { 
    label: `Pending (${daysUntilDue}d)`, 
    color: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-100",
    isOverdue: false
  };
}

type PaymentFilter = 'all' | 'paid' | 'unpaid';
type InvoiceFilter = 'all' | 'received' | 'missing';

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

export default function ClientDetailPage() {
  const [, params] = useRoute("/clients/:id");
  const clientId = params?.id ? parseInt(params.id) : 0;
  const [addRevenueOpen, setAddRevenueOpen] = useState(false);
  const [editRevenueOpen, setEditRevenueOpen] = useState(false);
  const [editingRevenue, setEditingRevenue] = useState<Revenue | null>(null);
  const [editClientOpen, setEditClientOpen] = useState(false);
  const [filterMonth, setFilterMonth] = useState<string>("");
  const [filterYear, setFilterYear] = useState<string>("");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');
  const [invoiceFilter, setInvoiceFilter] = useState<InvoiceFilter>('all');
  const fileInputRefs = useRef<{ [key: number]: HTMLInputElement | null }>({});
  const { toast } = useToast();

  const { data: client, isLoading: clientLoading } = useQuery<Client>({
    queryKey: ['/api/clients', clientId],
    queryFn: async () => {
      const res = await fetch(`/api/clients/${clientId}`, { credentials: 'include' });
      if (!res.ok) throw new Error('Failed to fetch client');
      return res.json();
    },
    enabled: !!clientId,
  });

  const { data: revenues, isLoading: revenuesLoading } = useQuery<Revenue[]>({
    queryKey: ['/api/revenues', clientId],
    queryFn: async () => {
      const res = await fetch(`/api/revenues?clientId=${clientId}`, { credentials: 'include' });
      if (!res.ok) throw new Error('Failed to fetch revenues');
      return res.json();
    },
    enabled: !!clientId,
  });

  const revenueForm = useForm<InsertRevenue>({
    defaultValues: {
      clientId,
      month: format(new Date(), 'yyyy-MM'),
      amount: "0.00",
      invoiceReceived: false,
      isPaid: false,
      notes: "",
    }
  });

  const clientForm = useForm<InsertClient>({
    defaultValues: client || {
      companyName: "",
      networkName: "",
      companyAddress: "",
      country: "",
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

  const updateClientMutation = useMutation({
    mutationFn: async (data: InsertClient) => {
      return await apiRequest('PUT', `/api/clients/${clientId}`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/clients', clientId] });
      queryClient.invalidateQueries({ queryKey: ['/api/clients'] });
      setEditClientOpen(false);
      toast({ title: "Client updated successfully" });
    },
    onError: () => {
      toast({ title: "Failed to update client", variant: "destructive" });
    }
  });

  const createRevenueMutation = useMutation({
    mutationFn: async (data: InsertRevenue) => {
      return await apiRequest('POST', '/api/revenues', { ...data, clientId });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/revenues', clientId] });
      queryClient.invalidateQueries({ queryKey: ['/api/revenues'] });
      setAddRevenueOpen(false);
      revenueForm.reset({ clientId, month: format(new Date(), 'yyyy-MM'), amount: "0.00" });
      toast({ title: "Revenue added successfully" });
    },
    onError: () => {
      toast({ title: "Failed to add revenue", variant: "destructive" });
    }
  });

  const updateRevenueMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: Partial<InsertRevenue> }) => {
      return await apiRequest('PUT', `/api/revenues/${id}`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/revenues', clientId] });
      queryClient.invalidateQueries({ queryKey: ['/api/revenues'] });
      setEditRevenueOpen(false);
      setEditingRevenue(null);
      toast({ title: "Revenue updated successfully" });
    }
  });

  const editRevenueForm = useForm<InsertRevenue>({
    defaultValues: {
      clientId,
      month: "",
      amount: "0.00",
      invoiceReceived: false,
      isPaid: false,
      notes: "",
    }
  });

  const openEditRevenue = (revenue: Revenue) => {
    setEditingRevenue(revenue);
    editRevenueForm.reset({
      clientId: revenue.clientId,
      month: revenue.month,
      amount: revenue.amount,
      invoiceReceived: revenue.invoiceReceived,
      isPaid: revenue.isPaid,
      notes: revenue.notes || "",
    });
    setEditRevenueOpen(true);
  };

  const handleEditRevenueSubmit = (data: InsertRevenue) => {
    if (editingRevenue) {
      updateRevenueMutation.mutate({ id: editingRevenue.id, data });
    }
  };

  const clearFilters = () => {
    setFilterMonth("");
    setFilterYear("");
    setPaymentFilter('all');
    setInvoiceFilter('all');
  };

  const hasActiveFilters = filterMonth || filterYear || paymentFilter !== 'all' || invoiceFilter !== 'all';

  const filteredRevenues = revenues?.filter(revenue => {
    if (filterMonth && filterYear) {
      const selectedMonth = `${filterYear}-${filterMonth}`;
      if (revenue.month !== selectedMonth) return false;
    } else if (filterYear) {
      if (!revenue.month.startsWith(filterYear)) return false;
    }
    
    if (paymentFilter === 'paid' && !revenue.isPaid) return false;
    if (paymentFilter === 'unpaid' && revenue.isPaid) return false;
    
    if (invoiceFilter === 'received' && !revenue.invoiceReceived) return false;
    if (invoiceFilter === 'missing' && revenue.invoiceReceived) return false;
    
    return true;
  });

  const deleteRevenueMutation = useMutation({
    mutationFn: async (id: number) => {
      return await apiRequest('DELETE', `/api/revenues/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/revenues', clientId] });
      queryClient.invalidateQueries({ queryKey: ['/api/revenues'] });
      toast({ title: "Revenue deleted" });
    }
  });

  const uploadInvoiceMutation = useMutation({
    mutationFn: async ({ revenueId, file }: { revenueId: number; file: File }) => {
      // Step 1: Request presigned URL from backend
      const urlRes = await fetch(`/api/revenues/${revenueId}/invoice`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: file.name,
          size: file.size,
          contentType: file.type || 'application/octet-stream',
        }),
        credentials: 'include',
      });
      if (!urlRes.ok) throw new Error('Failed to get upload URL');
      const { uploadURL, objectPath } = await urlRes.json();

      // Step 2: Upload file directly to presigned URL
      const uploadRes = await fetch(uploadURL, {
        method: 'PUT',
        body: file,
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
      });
      if (!uploadRes.ok) throw new Error('Upload to storage failed');

      // Step 3: Confirm upload with backend to save path in database
      const confirmRes = await fetch(`/api/revenues/${revenueId}/invoice`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: file.name,
          objectPath,
        }),
        credentials: 'include',
      });
      if (!confirmRes.ok) throw new Error('Failed to save invoice record');
      return confirmRes.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/revenues', clientId] });
      queryClient.invalidateQueries({ queryKey: ['/api/revenues'] });
      toast({ title: "Invoice uploaded successfully" });
    },
    onError: () => {
      toast({ title: "Failed to upload invoice", variant: "destructive" });
    }
  });

  const handleFileChange = (revenueId: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadInvoiceMutation.mutate({ revenueId, file });
    }
  };

  const deleteInvoiceMutation = useMutation({
    mutationFn: async (revenueId: number) => {
      const res = await apiRequest("DELETE", `/api/revenues/${revenueId}/invoice`);
      if (!res.ok) throw new Error('Delete failed');
      return revenueId;
    },
    onSuccess: (revenueId) => {
      queryClient.invalidateQueries({ queryKey: ['/api/revenues', clientId] });
      queryClient.invalidateQueries({ queryKey: ['/api/revenues'] });
      toast({ title: "Invoice removed successfully" });
      // Clear file input to allow re-uploading same file
      if (fileInputRefs.current[revenueId]) {
        fileInputRefs.current[revenueId]!.value = "";
      }
    },
    onError: () => {
      toast({ title: "Failed to remove invoice", variant: "destructive" });
    }
  });

  const uploadAgreementMutation = useMutation({
    mutationFn: async (file: File) => {
      // Step 1: Request presigned URL from backend
      const urlRes = await fetch(`/api/clients/${clientId}/agreement`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: file.name,
          size: file.size,
          contentType: file.type || 'application/octet-stream',
        }),
        credentials: 'include',
      });
      if (!urlRes.ok) throw new Error('Failed to get upload URL');
      const { uploadURL, objectPath } = await urlRes.json();

      // Step 2: Upload file directly to presigned URL
      const uploadRes = await fetch(uploadURL, {
        method: 'PUT',
        body: file,
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
      });
      if (!uploadRes.ok) throw new Error('Upload to storage failed');

      // Step 3: Confirm upload with backend to save path in database
      const confirmRes = await fetch(`/api/clients/${clientId}/agreement`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: file.name,
          objectPath,
        }),
        credentials: 'include',
      });
      if (!confirmRes.ok) throw new Error('Failed to save agreement record');
      return confirmRes.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/clients', clientId] });
      toast({ title: "Agreement uploaded successfully" });
    },
    onError: () => {
      toast({ title: "Failed to upload agreement", variant: "destructive" });
    }
  });

  const deleteAgreementMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("DELETE", `/api/clients/${clientId}/agreement`);
      if (!res.ok) throw new Error('Delete failed');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/clients', clientId] });
      toast({ title: "Agreement removed successfully" });
      // Reset the file input if it exists
      const input = document.getElementById('agreement-upload') as HTMLInputElement;
      if (input) input.value = '';
    },
    onError: () => {
      toast({ title: "Failed to remove agreement", variant: "destructive" });
    }
  });

  const handleAgreementFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadAgreementMutation.mutate(file);
    }
  };

  const handleDeleteInvoice = (revenueId: number) => {
    if (window.confirm("Are you sure you want to remove this invoice?")) {
      deleteInvoiceMutation.mutate(revenueId);
    }
  };

  const handleEditClient = () => {
    if (client) {
      clientForm.reset({
        companyName: client.companyName,
        networkName: client.networkName || "",
        companyAddress: client.companyAddress || "",
        taxNo: client.taxNo || "",
        country: client.country || "",
        networkStatus: client.networkStatus || "active",
        legalCompanyName: client.legalCompanyName || "",
        nameOnBankAccount: client.nameOnBankAccount || "",
        bankName: client.bankName || "",
        swiftCode: client.swiftCode || "",
        ibanAccountNo: client.ibanAccountNo || "",
        contactEmail: client.contactEmail || "",
        currency: client.currency || "USD",
        paymentTermDays: client.paymentTermDays || 30,
        minimumThreshold: client.minimumThreshold,
        isActive: client.isActive,
      });
      setEditClientOpen(true);
    }
  };

  const isLoading = clientLoading || revenuesLoading;

  if (isLoading) {
    return (
      <div className="p-6 space-y-6">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-64" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (!client) {
    return <div className="p-6">Client not found</div>;
  }

  const unpaidRevenues = revenues?.filter(r => !r.isPaid) || [];
  const unpaidTotal = unpaidRevenues.reduce((sum, r) => sum + parseFloat(r.amount), 0);
  
  // Invoice is considered received only if file actually exists
  const hasInvoice = (r: Revenue) => r.invoiceReceived && r.invoiceFilePath;
  
  const eligibleRevenues = unpaidRevenues.filter(r => {
    if (!hasInvoice(r)) return false;
    return isPaymentTermElapsed(r.month, client.paymentTermDays || 30);
  });
  const eligibleTotal = eligibleRevenues.reduce((sum, r) => sum + parseFloat(r.amount), 0);
  const thresholdMet = eligibleTotal >= parseFloat(client.minimumThreshold);
  
  // Calculate payment status based on cumulative unpaid vs threshold
  const cumulativeThresholdMet = unpaidTotal >= parseFloat(client.minimumThreshold);
  const hasInvoicesMissing = unpaidRevenues.some(r => !hasInvoice(r) && isPaymentTermElapsed(r.month, client.paymentTermDays || 30));
  
  const getPaymentStatusDisplay = () => {
    const threshold = parseFloat(client.minimumThreshold);
    if (unpaidTotal <= 0) {
      return { label: "No Balance", reasons: [] as string[], color: "bg-gray-100 text-gray-800 hover:bg-gray-100" };
    }
    if (unpaidTotal < threshold) {
      return { label: "Accumulating", reasons: [] as string[], color: "bg-yellow-100 text-yellow-800 hover:bg-yellow-100" };
    }
    if (eligibleTotal >= threshold) {
      return { label: "Ready to Pay", reasons: [] as string[], color: "bg-green-100 text-green-800 hover:bg-green-100" };
    }
    // Threshold met by cumulative but eligible amount is not enough
    const reasons: string[] = [];
    const hasAnyTermNotElapsed = unpaidRevenues.some(r => !isPaymentTermElapsed(r.month, client.paymentTermDays || 30));
    const hasAnyMissingInvoice = unpaidRevenues.some(r => !hasInvoice(r));
    if (hasAnyMissingInvoice) reasons.push("Pending Invoice");
    if (hasAnyTermNotElapsed) reasons.push("Pending Term");
    if (eligibleTotal > 0 && eligibleTotal < threshold) reasons.push("Eligible Below Threshold");
    return { label: "Threshold Met", reasons, color: "bg-blue-100 text-blue-800 hover:bg-blue-100" };
  };
  
  const paymentStatus = getPaymentStatusDisplay();

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => window.history.length > 1 ? window.history.back() : window.location.href = "/"}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold" data-testid="text-client-name">{client.companyName}</h1>
            <p className="text-muted-foreground">{client.networkName || 'No network name'}</p>
          </div>
        </div>
        <Button variant="outline" onClick={handleEditClient} data-testid="button-edit-client">
          <Pencil className="h-4 w-4 mr-2" />
          Edit Client
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-medium">Company Info</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div>
              <p className="text-sm text-muted-foreground">Legal Name: {client.legalCompanyName || '-'}</p>
              <p className="text-sm text-muted-foreground">Country: {client.country || '-'}</p>
              <p className="text-sm text-muted-foreground">Tax No: {client.taxNo || '-'}</p>
              <p className="text-sm text-muted-foreground">Address: {client.companyAddress || '-'}</p>
              <p className="text-sm text-muted-foreground">Contact: {client.contactEmail || '-'}</p>
              <p className="text-sm text-muted-foreground mt-2 flex items-center gap-2">
                Status: 
                <Badge variant={client.networkStatus === 'active' ? 'default' : 'secondary'} className={client.networkStatus === 'active' ? 'bg-green-100 text-green-800 hover:bg-green-100' : ''}>
                  {client.networkStatus === 'active' ? 'Active' : 'Passive'}
                </Badge>
              </p>
              
              <div className="mt-4 pt-4 border-t">
                <p className="text-sm font-medium mb-2">Signed Agreement</p>
                {client.agreementFilePath ? (
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1 justify-start overflow-hidden"
                      onClick={() => window.open(`/api/clients/${client.id}/agreement/download`, '_blank')}
                    >
                      <Download className="h-4 w-4 mr-2 flex-shrink-0" />
                      <span className="truncate">{client.agreementFileName}</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 text-muted-foreground hover:text-destructive"
                      onClick={() => {
                        if (window.confirm("Are you sure you want to remove the agreement?")) {
                          deleteAgreementMutation.mutate();
                        }
                      }}
                      disabled={deleteAgreementMutation.isPending}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <Input
                      type="file"
                      className="hidden"
                      id="agreement-upload"
                      onChange={handleAgreementFileChange}
                      accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      asChild
                    >
                      <label htmlFor="agreement-upload" className="cursor-pointer">
                        <Upload className="h-4 w-4 mr-2" />
                        Upload Agreement
                      </label>
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-medium">Bank Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div>
              <p className="text-sm text-muted-foreground">Account Name: {client.nameOnBankAccount || '-'}</p>
              <p className="text-sm text-muted-foreground">Bank: {client.bankName || '-'}</p>
              <p className="text-sm text-muted-foreground">SWIFT: {client.swiftCode || '-'}</p>
              <p className="text-sm text-muted-foreground">IBAN: {client.ibanAccountNo || '-'}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-medium">Payment Settings</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div>
              <p className="text-sm text-muted-foreground">Currency: {client.currency}</p>
              <p className="text-sm text-muted-foreground">Payment Term: {client.paymentTermDays} days from month end</p>
              <p className="text-sm text-muted-foreground">Payment Threshold: {parseFloat(client.minimumThreshold).toLocaleString('en-US', { minimumFractionDigits: 2 })} {client.currency === "EUR" ? "€" : "$"}</p>
              <div className="mt-4 pt-4 border-t">
                <p className="text-sm font-medium">Total Unpaid: {unpaidTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })} {client.currency === "EUR" ? "€" : "$"}</p>
                <p className="text-sm text-muted-foreground">Eligible Amount: {eligibleTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })} {client.currency === "EUR" ? "€" : "$"} {eligibleTotal >= parseFloat(client.minimumThreshold) ? "" : eligibleTotal > 0 ? "(below threshold)" : ""}</p>
                <div className="mt-2 flex flex-col gap-1">
                  <Badge variant="secondary" className={paymentStatus.color}>
                    {paymentStatus.label}
                  </Badge>
                  {paymentStatus.reasons.length > 0 && (
                    <div className="flex flex-col">
                      {paymentStatus.reasons.map((reason, i) => (
                        <span key={i} className="text-xs text-muted-foreground">• {reason}</span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Dialog open={editClientOpen} onOpenChange={setEditClientOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Client</DialogTitle>
          </DialogHeader>
          <Form {...clientForm}>
            <form onSubmit={clientForm.handleSubmit((data) => updateClientMutation.mutate(data))} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={clientForm.control}
                  name="companyName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Company Name *</FormLabel>
                      <FormControl>
                        <Input {...field} data-testid="input-edit-company-name" />
                      </FormControl>
                    </FormItem>
                  )}
                />
                <FormField
                  control={clientForm.control}
                  name="networkName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Network Name</FormLabel>
                      <FormControl>
                        <Input {...field} value={field.value || ""} />
                      </FormControl>
                    </FormItem>
                  )}
                />
                <FormField
                  control={clientForm.control}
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
                  control={clientForm.control}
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
                  control={clientForm.control}
                  name="country"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Country</FormLabel>
                      <FormControl>
                        <Input {...field} value={field.value || ""} />
                      </FormControl>
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={clientForm.control}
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
                  control={clientForm.control}
                  name="networkStatus"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Network Status</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value || "active"}>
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
                  control={clientForm.control}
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
                    control={clientForm.control}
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
                    control={clientForm.control}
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
                    control={clientForm.control}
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
                    control={clientForm.control}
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
                    control={clientForm.control}
                    name="currency"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Currency</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || "USD"}>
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
                    control={clientForm.control}
                    name="paymentTermDays"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Payment Term (days)</FormLabel>
                        <Select onValueChange={(v) => field.onChange(parseInt(v))} value={String(field.value || 30)}>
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
                    control={clientForm.control}
                    name="minimumThreshold"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Min. Threshold</FormLabel>
                        <FormControl>
                          <Input type="number" step="0.01" {...field} />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4">
                <Button type="submit" disabled={updateClientMutation.isPending} data-testid="button-save-client">
                  {updateClientMutation.isPending ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <CardTitle>Revenue History</CardTitle>
          <div className="flex gap-2">
            <Dialog open={addRevenueOpen} onOpenChange={setAddRevenueOpen}>
              <DialogTrigger asChild>
                <Button data-testid="button-add-revenue">
                  <Plus className="h-4 w-4 mr-2" />
                  Add Revenue
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Add Revenue Entry</DialogTitle>
                </DialogHeader>
                <Form {...revenueForm}>
                  <form onSubmit={revenueForm.handleSubmit((data) => createRevenueMutation.mutate(data))} className="space-y-4">
                    <FormField
                      control={revenueForm.control}
                      name="month"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Month (YYYY-MM)</FormLabel>
                          <FormControl>
                            <Input type="month" {...field} data-testid="input-revenue-month" />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={revenueForm.control}
                      name="amount"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Amount ({client.currency})</FormLabel>
                          <FormControl>
                            <Input type="number" step="0.01" {...field} data-testid="input-revenue-amount" />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={revenueForm.control}
                      name="notes"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Notes</FormLabel>
                          <FormControl>
                            <Textarea {...field} value={field.value || ""} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <Button type="submit" className="w-full" disabled={createRevenueMutation.isPending} data-testid="button-submit-revenue">
                      {createRevenueMutation.isPending ? "Adding..." : "Add Entry"}
                    </Button>
                  </form>
                </Form>
              </DialogContent>
            </Dialog>

            <Dialog open={editRevenueOpen} onOpenChange={setEditRevenueOpen}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Edit Revenue Entry</DialogTitle>
                </DialogHeader>
                <Form {...editRevenueForm}>
                  <form onSubmit={editRevenueForm.handleSubmit(handleEditRevenueSubmit)} className="space-y-4">
                    <FormField
                      control={editRevenueForm.control}
                      name="month"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Month (YYYY-MM)</FormLabel>
                          <FormControl>
                            <Input type="month" {...field} data-testid="input-edit-revenue-month" />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={editRevenueForm.control}
                      name="amount"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Amount ({client.currency})</FormLabel>
                          <FormControl>
                            <Input type="number" step="0.01" {...field} data-testid="input-edit-revenue-amount" />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={editRevenueForm.control}
                      name="notes"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Notes</FormLabel>
                          <FormControl>
                            <Textarea {...field} value={field.value || ""} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <Button type="submit" className="w-full" disabled={updateRevenueMutation.isPending} data-testid="button-update-revenue">
                      {updateRevenueMutation.isPending ? "Updating..." : "Update Entry"}
                    </Button>
                  </form>
                </Form>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-4 mb-6">
            <div className="space-y-1">
              <label className="text-sm font-medium">Month</label>
              <div className="flex gap-2">
                <Select value={filterMonth || "all"} onValueChange={(v) => setFilterMonth(v === "all" ? "" : v)}>
                  <SelectTrigger className="w-32" data-testid="select-filter-revenue-month">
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
                  <SelectTrigger className="w-24" data-testid="select-filter-revenue-year">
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
            <div className="space-y-1">
              <label className="text-sm font-medium">Payment</label>
              <Select value={paymentFilter} onValueChange={(v) => setPaymentFilter(v as PaymentFilter)}>
                <SelectTrigger className="w-32" data-testid="select-filter-payment-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="paid">Paid</SelectItem>
                  <SelectItem value="unpaid">Unpaid</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Invoice</label>
              <Select value={invoiceFilter} onValueChange={(v) => setInvoiceFilter(v as InvoiceFilter)}>
                <SelectTrigger className="w-32" data-testid="select-filter-invoice-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="received">Received</SelectItem>
                  <SelectItem value="missing">Missing</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters} data-testid="button-clear-revenue-filters" className="mt-7">
                <Calendar className="h-4 w-4 mr-2" />
                Clear
              </Button>
            )}
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Expected Pay Date</TableHead>
                <TableHead>Invoice</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-center">Paid</TableHead>
                <TableHead>Notes</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRevenues?.map(revenue => {
                const status = getRevenueStatus(revenue, client.paymentTermDays || 30, thresholdMet);
                return (
                  <TableRow key={revenue.id} data-testid={`row-revenue-${revenue.id}`}>
                    <TableCell className="font-medium">{revenue.month}</TableCell>
                    <TableCell className="text-right">{client.currency === "EUR" ? "€" : (client.currency === "TRY" ? "₺" : (client.currency === "GBP" ? "£" : "$"))}{parseFloat(revenue.amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                    <TableCell className={isPaymentTermElapsed(revenue.month, client.paymentTermDays || 30) && !revenue.isPaid ? "text-red-600 font-bold" : ""}>
                      {(() => {
                        const monthEnd = getMonthEndDate(revenue.month);
                        const expectedDate = new Date(monthEnd);
                        expectedDate.setDate(expectedDate.getDate() + (client.paymentTermDays || 30));
                        return format(expectedDate, 'MMM d, yyyy');
                      })()}
                    </TableCell>
                    <TableCell>
                      {revenue.invoiceFilePath ? (
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => window.open(`/api/revenues/${revenue.id}/invoice/download`, '_blank')}
                            data-testid={`button-download-invoice-${revenue.id}`}
                          >
                            <Download className="h-4 w-4 mr-1" />
                            {revenue.invoiceFileName || 'Download'}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDeleteInvoice(revenue.id)}
                            disabled={deleteInvoiceMutation.isPending}
                            data-testid={`button-delete-invoice-${revenue.id}`}
                            title="Remove invoice"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      ) : (
                        <>
                          <input
                            type="file"
                            ref={(el) => { fileInputRefs.current[revenue.id] = el; }}
                            onChange={(e) => handleFileChange(revenue.id, e)}
                            className="hidden"
                            accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                          />
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => fileInputRefs.current[revenue.id]?.click()}
                            data-testid={`button-upload-invoice-${revenue.id}`}
                          >
                            <Upload className="h-4 w-4 mr-1" />
                            Upload
                          </Button>
                        </>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge className={status.color}>{status.label}</Badge>
                    </TableCell>
                    <TableCell className="text-center">
                      <Checkbox
                        checked={revenue.isPaid}
                        onCheckedChange={(checked) => {
                          updateRevenueMutation.mutate({
                            id: revenue.id,
                            data: { isPaid: checked as boolean, paidDate: checked ? new Date() : null }
                          });
                        }}
                        data-testid={`checkbox-paid-${revenue.id}`}
                      />
                    </TableCell>
                    <TableCell className="max-w-32 truncate">{revenue.notes || '-'}</TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openEditRevenue(revenue)}
                          data-testid={`button-edit-revenue-${revenue.id}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => deleteRevenueMutation.mutate(revenue.id)}
                          data-testid={`button-delete-revenue-${revenue.id}`}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
              {(!filteredRevenues || filteredRevenues.length === 0) && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                    {hasActiveFilters ? "No revenue records match the current filters." : "No revenue records yet. Add your first entry above."}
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
