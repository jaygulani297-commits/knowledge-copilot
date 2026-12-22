import type { User } from "@/types/api";

export const users: User[] = [
  {
    id: "u_priya",
    name: "Priya",
    title: "ESG programme manager",
    role: "customer_admin",
    customer_id: "org01",
    customer_name: "Northwind Components",
    access_groups: ["all_staff"],
  },
  {
    id: "u_rahul",
    name: "Rahul",
    title: "Operations analyst",
    role: "member",
    customer_id: "org01",
    customer_name: "Northwind Components",
    access_groups: ["all_staff", "operations"],
  },
  {
    id: "u_farah",
    name: "Farah",
    title: "Finance controller",
    role: "member",
    customer_id: "org01",
    customer_name: "Northwind Components",
    access_groups: ["all_staff", "finance"],
  },
  {
    id: "u_elena",
    name: "Elena",
    title: "Sustainability head",
    role: "customer_admin",
    customer_id: "org02",
    customer_name: "Eastfield Textiles",
    access_groups: ["all_staff"],
  },
  {
    id: "u_ops",
    name: "Sam",
    title: "Platform team",
    role: "platform_admin",
    customer_id: "platform",
    customer_name: "Platform team",
    access_groups: ["all_staff"],
  },
];
