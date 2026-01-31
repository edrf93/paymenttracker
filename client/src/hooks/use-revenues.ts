import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, buildUrl } from "@shared/routes";
import type { InsertRevenue } from "@shared/schema";

export function useRevenues(clientId?: number) {
  return useQuery({
    queryKey: [api.revenues.list.path, clientId],
    queryFn: async () => {
      let url = api.revenues.list.path;
      if (clientId) {
        url += `?clientId=${clientId}`;
      }
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to fetch revenues");
      return api.revenues.list.responses[200].parse(await res.json());
    },
  });
}

export function useCreateRevenue() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: InsertRevenue) => {
      const validated = api.revenues.create.input.parse(data);
      const res = await fetch(api.revenues.create.path, {
        method: api.revenues.create.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validated),
      });
      if (!res.ok) {
        if (res.status === 400) {
          const error = api.revenues.create.responses[400].parse(await res.json());
          throw new Error(error.message);
        }
        throw new Error("Failed to create revenue entry");
      }
      return api.revenues.create.responses[201].parse(await res.json());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.revenues.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.clients.list.path] }); // To update balances
    },
  });
}

export function useUpdateRevenue() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: { id: number } & Partial<InsertRevenue>) => {
      const validated = api.revenues.update.input.parse(updates);
      const url = buildUrl(api.revenues.update.path, { id });
      const res = await fetch(url, {
        method: api.revenues.update.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validated),
      });
      if (!res.ok) throw new Error("Failed to update revenue");
      return api.revenues.update.responses[200].parse(await res.json());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.revenues.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.clients.list.path] });
    },
  });
}

export function useDeleteRevenue() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const url = buildUrl(api.revenues.delete.path, { id });
      const res = await fetch(url, { method: api.revenues.delete.method });
      if (!res.ok) throw new Error("Failed to delete revenue");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.revenues.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.clients.list.path] });
    },
  });
}
