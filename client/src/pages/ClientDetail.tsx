import { useRoute } from "wouter";
import { useClient } from "@/hooks/use-clients";
import { useRevenues, useUpdateRevenue, useDeleteRevenue } from "@/hooks/use-revenues";
import { AddRevenueDialog } from "@/components/AddRevenueDialog";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ArrowLeft, Loader2, Trash2, Building2, Wallet } from "lucide-react";
import { Link } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { format, parseISO } from "date-fns";

export default function ClientDetail() {
  const [match, params] = useRoute("/clients/:id");
  const id = params?.id ? parseInt(params.id) : 0;
  
  const { data: client, isLoading: loadingClient } = useClient(id);
  const { data: revenues, isLoading: loadingRevenues } = useRevenues(id);
  const updateRevenue = useUpdateRevenue();
  const deleteRevenue = useDeleteRevenue();
  const { toast } = useToast();

  if (loadingClient || loadingRevenues) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-50">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!client) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4">
        <h1 className="text-2xl font-bold">Client Not Found</h1>
        <Link href="/">
          <Button variant="outline">Go Back</Button>
        </Link>
      </div>
    );
  }

  const handleDelete = (revenueId: number) => {
    if (confirm("Are you sure you want to delete this revenue entry?")) {
      deleteRevenue.mutate(revenueId, {
        onSuccess: () => {
          toast({ title: "Deleted", description: "Revenue entry removed" });
        },
      });
    }
  };

  const handleToggle = (revenueId: number, field: "invoiceReceived" | "isPaid", currentValue: boolean) => {
    updateRevenue.mutate(
      { id: revenueId, [field]: !currentValue },
      {
        onSuccess: () => {
          toast({ title: "Updated", description: "Status updated successfully" });
        },
      }
    );
  };

  const totalRevenue = revenues?.reduce((sum, rev) => sum + Number(rev.amount), 0) || 0;
  const pendingPayment = revenues
    ?.filter(r => !r.isPaid)
    .reduce((sum, rev) => sum + Number(rev.amount), 0) || 0;

  return (
    <div className="min-h-screen bg-slate-50/50 p-6 lg:p-10">
      <div className="max-w-6xl mx-auto space-y-8">
        
        {/* Header */}
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <Link href="/" className="inline-flex items-center text-sm text-muted-foreground hover:text-primary transition-colors mb-2">
              <ArrowLeft className="mr-1 h-4 w-4" /> Back to Dashboard
            </Link>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">{client.companyName}</h1>
            <div className="flex items-center gap-2 text-muted-foreground">
              <span className="text-sm">{client.email || "No email"}</span>
              <span>•</span>
              <span className="text-sm">Threshold: ${Number(client.minimumThreshold).toFixed(2)}</span>
            </div>
          </div>
          <div className="flex gap-3">
             {/* Edit client button could go here */}
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Card className="border-l-4 border-l-primary shadow-sm hover:shadow-md transition-shadow">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Pending</CardTitle>
              <Wallet className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-primary">
                ${pendingPayment.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Awaiting payment
              </p>
            </CardContent>
          </Card>
          
          <Card className="shadow-sm hover:shadow-md transition-shadow">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Lifetime Revenue</CardTitle>
              <Building2 className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                ${totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Total earnings recorded
              </p>
            </CardContent>
          </Card>
          
          <Card className="shadow-sm hover:shadow-md transition-shadow bg-white/50 border-dashed">
             <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Bank Details</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-sm font-mono text-slate-700 break-all">
                {client.bankDetails || "No bank details provided"}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Revenue Table */}
        <Card className="shadow-md border-slate-200 overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between bg-white border-b border-slate-100">
            <div>
              <CardTitle>Revenue History</CardTitle>
              <CardDescription>Track monthly earnings and payment status.</CardDescription>
            </div>
            <AddRevenueDialog clientId={id} />
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead className="w-[150px]">Month</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead className="text-center">Invoice Rcvd</TableHead>
                  <TableHead className="text-center">Paid</TableHead>
                  <TableHead className="w-[300px]">Notes</TableHead>
                  <TableHead className="w-[50px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {revenues && revenues.length > 0 ? (
                  revenues.map((rev) => (
                    <TableRow key={rev.id} className="hover:bg-slate-50/50">
                      <TableCell className="font-medium font-mono text-slate-700">
                        {rev.month}
                      </TableCell>
                      <TableCell className="font-semibold text-slate-900">
                        ${Number(rev.amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell className="text-center">
                        <div className="flex justify-center">
                          <Checkbox 
                            checked={rev.invoiceReceived} 
                            onCheckedChange={() => handleToggle(rev.id, "invoiceReceived", rev.invoiceReceived)}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="text-center">
                        <div className="flex justify-center">
                          <Checkbox 
                            checked={rev.isPaid}
                            onCheckedChange={() => handleToggle(rev.id, "isPaid", rev.isPaid)}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-slate-500 max-w-[300px] truncate">
                        {rev.notes || "-"}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-slate-400 hover:text-red-500"
                          onClick={() => handleDelete(rev.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                      No revenue records found. Add the first one!
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
