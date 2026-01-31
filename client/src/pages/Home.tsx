import { useState } from "react";
import { Link } from "wouter";
import { useClients } from "@/hooks/use-clients";
import { useRevenues } from "@/hooks/use-revenues";
import { CreateClientDialog } from "@/components/CreateClientDialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Search, Loader2, ChevronRight, TrendingUp, DollarSign, AlertCircle } from "lucide-react";

export default function Home() {
  const { data: clients, isLoading: loadingClients } = useClients();
  const { data: allRevenues, isLoading: loadingRevenues } = useRevenues();
  const [search, setSearch] = useState("");
  const [showOnlyPayable, setShowOnlyPayable] = useState(false);

  if (loadingClients || loadingRevenues) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-50">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Calculate balances
  const clientBalances = clients?.map(client => {
    const clientRevenues = allRevenues?.filter(r => r.clientId === client.id) || [];
    const balanceDue = clientRevenues
      .filter(r => !r.isPaid)
      .reduce((sum, r) => sum + Number(r.amount), 0);
    
    const threshold = Number(client.minimumThreshold);
    let status: 'payable' | 'accumulating' | 'paid' = 'paid';
    
    if (balanceDue > 0) {
      status = balanceDue >= threshold ? 'payable' : 'accumulating';
    }

    return {
      ...client,
      balanceDue,
      status
    };
  }) || [];

  // Filter logic
  const filteredClients = clientBalances.filter(client => {
    const matchesSearch = client.companyName.toLowerCase().includes(search.toLowerCase());
    const matchesFilter = showOnlyPayable ? client.status === 'payable' : true;
    return matchesSearch && matchesFilter;
  });

  const totalBalanceDue = clientBalances.reduce((sum, c) => sum + c.balanceDue, 0);
  const payableCount = clientBalances.filter(c => c.status === 'payable').length;

  return (
    <div className="min-h-screen bg-slate-50/50 p-6 lg:p-10 font-sans">
      <div className="max-w-7xl mx-auto space-y-8">
        
        {/* Header Section */}
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 font-display">
              Payment Dashboard
            </h1>
            <p className="text-muted-foreground mt-2 text-lg">
              Track client revenues and manage monthly payouts efficiently.
            </p>
          </div>
          <CreateClientDialog />
        </div>

        {/* KPI Cards */}
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="bg-white shadow-sm border-l-4 border-l-blue-500 hover:shadow-md transition-all">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-slate-600">Total Outstanding</CardTitle>
              <DollarSign className="h-4 w-4 text-blue-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900">
                ${totalBalanceDue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-muted-foreground mt-1">Total unpaid balance across all clients</p>
            </CardContent>
          </Card>
          
          <Card className="bg-white shadow-sm border-l-4 border-l-green-500 hover:shadow-md transition-all">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-slate-600">Payable Clients</CardTitle>
              <AlertCircle className="h-4 w-4 text-green-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900">{payableCount}</div>
              <p className="text-xs text-muted-foreground mt-1">Clients reached minimum threshold</p>
            </CardContent>
          </Card>

          <Card className="bg-white shadow-sm border-l-4 border-l-purple-500 hover:shadow-md transition-all">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-slate-600">Active Clients</CardTitle>
              <TrendingUp className="h-4 w-4 text-purple-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900">{clients?.length || 0}</div>
              <p className="text-xs text-muted-foreground mt-1">Total companies registered</p>
            </CardContent>
          </Card>
        </div>

        {/* Main Table Section */}
        <Card className="shadow-lg border-slate-200 overflow-hidden">
          <CardHeader className="bg-white border-b border-slate-100 pb-4">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="relative w-full md:w-96">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search companies..."
                  className="pl-9 bg-slate-50 border-slate-200 focus:bg-white transition-colors"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2">
                <Switch 
                  id="payable-filter" 
                  checked={showOnlyPayable} 
                  onCheckedChange={setShowOnlyPayable}
                />
                <Label htmlFor="payable-filter" className="text-sm font-medium cursor-pointer">
                  Show Payable Only
                </Label>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead className="w-[300px]">Company</TableHead>
                  <TableHead>Min. Threshold</TableHead>
                  <TableHead>Balance Due</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredClients.length > 0 ? (
                  filteredClients.map((client) => (
                    <TableRow key={client.id} className="group hover:bg-slate-50/80 transition-colors">
                      <TableCell className="font-semibold text-slate-900">
                        {client.companyName}
                      </TableCell>
                      <TableCell className="font-mono text-slate-600">
                        ${Number(client.minimumThreshold).toFixed(2)}
                      </TableCell>
                      <TableCell className="font-mono font-medium text-slate-900">
                        ${client.balanceDue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell>
                        {client.status === 'payable' && (
                          <Badge className="bg-green-100 text-green-700 hover:bg-green-200 border-green-200 shadow-none">
                            Payable
                          </Badge>
                        )}
                        {client.status === 'accumulating' && (
                          <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-200 border-amber-200 shadow-none">
                            Accumulating
                          </Badge>
                        )}
                        {client.status === 'paid' && (
                          <Badge variant="outline" className="text-slate-500 bg-slate-50 border-slate-200">
                            All Paid
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Link href={`/clients/${client.id}`}>
                          <Button variant="ghost" size="sm" className="group-hover:text-primary group-hover:bg-primary/5 transition-all">
                            Details <ChevronRight className="ml-1 h-4 w-4" />
                          </Button>
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                      No clients found matching your criteria.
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
