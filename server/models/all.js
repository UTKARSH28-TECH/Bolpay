// Every collection, so that each way of starting the server creates the same indexes.
import { Counter } from "./Counter.js";
import { Customer } from "./Customer.js";
import { Expense } from "./Expense.js";
import { LedgerEntry } from "./LedgerEntry.js";
import { Product } from "./Product.js";
import { Purchase } from "./Purchase.js";
import { Session } from "./Session.js";
import { Shop } from "./Shop.js";
import { StockMovement } from "./StockMovement.js";
import { Supplier } from "./Supplier.js";
import { SupplierEntry } from "./SupplierEntry.js";
import { Transaction } from "./Transaction.js";
import { User } from "./User.js";

export const ALL_MODELS = [User, Shop, Session, Transaction, Product, StockMovement, Counter, Customer, LedgerEntry, Supplier, SupplierEntry, Purchase, Expense];
