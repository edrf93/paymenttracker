import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { insertRevenueSchema, type InsertRevenue } from "@shared/schema";
import { useCreateRevenue } from "@/hooks/use-revenues";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Plus } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";

interface AddRevenueDialogProps {
  clientId: number;
}

export function AddRevenueDialog({ clientId }: AddRevenueDialogProps) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const createRevenue = useCreateRevenue();

  const form = useForm<InsertRevenue>({
    resolver: zodResolver(insertRevenueSchema),
    defaultValues: {
      clientId,
      amount: "0.00",
      month: format(new Date(), "yyyy-MM"),
      notes: "",
      invoiceReceived: false,
      isPaid: false,
    },
  });

  const onSubmit = (data: InsertRevenue) => {
    createRevenue.mutate(data, {
      onSuccess: () => {
        setOpen(false);
        form.reset({
          clientId,
          amount: "0.00",
          month: format(new Date(), "yyyy-MM"),
          notes: "",
          invoiceReceived: false,
          isPaid: false,
        });
        toast({
          title: "Success",
          description: "Revenue added successfully",
        });
      },
      onError: (error) => {
        toast({
          title: "Error",
          description: error.message,
          variant: "destructive",
        });
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-2">
          <Plus className="h-4 w-4" /> Add Revenue
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Add Monthly Revenue</DialogTitle>
          <DialogDescription>
            Record earnings for a specific month.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="month"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Month</FormLabel>
                  <FormControl>
                    <Input type="month" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="amount"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Amount ($)</FormLabel>
                  <FormControl>
                    <Input type="number" step="0.01" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes (Optional)</FormLabel>
                  <FormControl>
                    <Textarea placeholder="Details about this revenue..." {...field} value={field.value || ""} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="flex justify-end pt-4">
              <Button type="submit" disabled={createRevenue.isPending}>
                {createRevenue.isPending ? "Saving..." : "Save Revenue"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
