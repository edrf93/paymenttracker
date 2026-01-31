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
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Plus, Upload, Download, Trash2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { Form, FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import type { Client, Revenue, InsertRevenue } from "@shared/schema";
import { format } from "date-fns";

function getRevenueStatus(revenue: Revenue, paymentTermDays: number, thresholdMet: boolean) {
  if (revenue.isPaid) return { label: "Paid", color: "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-100" };
  if (!revenue.invoiceReceived) return { label: "Awaiting Invoice", color: "bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-100" };
  
  const createdAt = new Date(revenue.createdAt!);
  const daysElapsed = Math.floor((Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24));
  
  if (daysElapsed >= paymentTermDays && thresholdMet) {
    return { label: "Ready to Pay", color: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100" };
  }
  if (daysElapsed >= paymentTermDays && !thresholdMet) {
    return { label: "Below Threshold", color: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-100" };
  }
  return { label: `Pending (${paymentTermDays - daysElapsed}d)`, color: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-100" };
}

export default function ClientDetailPage() {
  const [, params] = useRoute("/clients/:id");
  const clientId = params?.id ? parseInt(params.id) : 0;
  const [addRevenueOpen, setAddRevenueOpen] = useState(false);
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

  const form = useForm<InsertRevenue>({
    defaultValues: {
      clientId,
      month: format(new Date(), 'yyyy-MM'),
      amount: "0.00",
      invoiceReceived: false,
      isPaid: false,
      notes: "",
    }
  });

  const createRevenueMutation = useMutation({
    mutationFn: async (data: InsertRevenue) => {
      return await apiRequest('POST', '/api/revenues', { ...data, clientId });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/revenues', clientId] });
      setAddRevenueOpen(false);
      form.reset({ clientId, month: format(new Date(), 'yyyy-MM'), amount: "0.00" });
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
    }
  });

  const deleteRevenueMutation = useMutation({
    mutationFn: async (id: number) => {
      return await apiRequest('DELETE', `/api/revenues/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/revenues', clientId] });
      toast({ title: "Revenue deleted" });
    }
  });

  const uploadInvoiceMutation = useMutation({
    mutationFn: async ({ revenueId, file }: { revenueId: number; file: File }) => {
      const formData = new FormData();
      formData.append('invoice', file);
      const res = await fetch(`/api/revenues/${revenueId}/invoice`, {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Upload failed');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/revenues', clientId] });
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

  const unpaidTotal = revenues?.filter(r => !r.isPaid).reduce((sum, r) => sum + parseFloat(r.amount), 0) || 0;
  const thresholdMet = unpaidTotal >= parseFloat(client.minimumThreshold);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/clients">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-bold" data-testid="text-client-name">{client.companyName}</h1>
          <p className="text-muted-foreground">{client.networkName || 'No network name'}</p>
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Company Info</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div><span className="text-muted-foreground">Legal Name:</span> {client.legalCompanyName || '-'}</div>
            <div><span className="text-muted-foreground">Tax No:</span> {client.taxNo || '-'}</div>
            <div><span className="text-muted-foreground">Address:</span> {client.companyAddress || '-'}</div>
            <div><span className="text-muted-foreground">Contact:</span> {client.contactEmail || '-'}</div>
            <div>
              <span className="text-muted-foreground">Status:</span>{' '}
              {client.networkStatus === 'active' ? (
                <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100">Active</Badge>
              ) : (
                <Badge variant="secondary">Passive</Badge>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Bank Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div><span className="text-muted-foreground">Account Name:</span> {client.nameOnBankAccount || '-'}</div>
            <div><span className="text-muted-foreground">Bank:</span> {client.bankName || '-'}</div>
            <div><span className="text-muted-foreground">SWIFT:</span> {client.swiftCode || '-'}</div>
            <div><span className="text-muted-foreground">IBAN:</span> {client.ibanAccountNo || '-'}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Payment Settings</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div><span className="text-muted-foreground">Currency:</span> {client.currency || 'USD'}</div>
            <div><span className="text-muted-foreground">Payment Term:</span> {client.paymentTermDays || 30} days</div>
            <div><span className="text-muted-foreground">Min Threshold:</span> ${parseFloat(client.minimumThreshold).toFixed(2)}</div>
            <div className="pt-2 border-t">
              <span className="text-muted-foreground">Unpaid Balance:</span>{' '}
              <span className="font-bold">${unpaidTotal.toFixed(2)}</span>
            </div>
            <div>
              {thresholdMet ? (
                <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100">Threshold Met</Badge>
              ) : (
                <Badge variant="secondary">Below Threshold</Badge>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle>Revenue History</CardTitle>
          <Dialog open={addRevenueOpen} onOpenChange={setAddRevenueOpen}>
            <DialogTrigger asChild>
              <Button size="sm" data-testid="button-add-revenue">
                <Plus className="h-4 w-4 mr-2" />
                Add Revenue
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add Monthly Revenue</DialogTitle>
              </DialogHeader>
              <Form {...form}>
                <form onSubmit={form.handleSubmit((data) => createRevenueMutation.mutate(data))} className="space-y-4">
                  <FormField
                    control={form.control}
                    name="month"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Month</FormLabel>
                        <FormControl>
                          <Input type="month" {...field} data-testid="input-revenue-month" />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="amount"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Amount</FormLabel>
                        <FormControl>
                          <Input type="number" step="0.01" {...field} data-testid="input-revenue-amount" />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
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
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => setAddRevenueOpen(false)}>Cancel</Button>
                    <Button type="submit" disabled={createRevenueMutation.isPending} data-testid="button-submit-revenue">
                      {createRevenueMutation.isPending ? "Adding..." : "Add Revenue"}
                    </Button>
                  </div>
                </form>
              </Form>
            </DialogContent>
          </Dialog>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Invoice</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Paid</TableHead>
                <TableHead>Notes</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {revenues?.map(revenue => {
                const status = getRevenueStatus(revenue, client.paymentTermDays || 30, thresholdMet);
                return (
                  <TableRow key={revenue.id} data-testid={`row-revenue-${revenue.id}`}>
                    <TableCell className="font-medium">{revenue.month}</TableCell>
                    <TableCell className="text-right">${parseFloat(revenue.amount).toFixed(2)}</TableCell>
                    <TableCell>
                      {revenue.invoiceFilePath ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => window.open(`/api/revenues/${revenue.id}/invoice/download`, '_blank')}
                          data-testid={`button-download-invoice-${revenue.id}`}
                        >
                          <Download className="h-4 w-4 mr-1" />
                          {revenue.invoiceFileName || 'Download'}
                        </Button>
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
                    <TableCell>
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
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => deleteRevenueMutation.mutate(revenue.id)}
                        data-testid={`button-delete-revenue-${revenue.id}`}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {(!revenues || revenues.length === 0) && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                    No revenue records yet. Add your first entry above.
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
