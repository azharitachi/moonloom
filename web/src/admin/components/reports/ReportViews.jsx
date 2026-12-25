import { Summary, summaryCsv } from './views/SummaryReport.jsx';
import { Tax, taxCsv } from './views/TaxReport.jsx';
import { Products, productsCsv } from './views/ProductsReport.jsx';
import { Categories, categoriesCsv } from './views/CategoriesReport.jsx';
import { Payments, paymentsCsv } from './views/PaymentsReport.jsx';
import { Discounts, discountsCsv } from './views/DiscountsReport.jsx';
import { Returns, returnsCsv } from './views/ReturnsReport.jsx';
import { Customers, customersCsv } from './views/CustomersReport.jsx';
import { Locations, locationsCsv } from './views/LocationsReport.jsx';
import { Branches, branchesCsv } from './views/BranchesReport.jsx';
import { Cashiers, cashiersCsv } from './views/CashiersReport.jsx';
import { Stock, stockCsv } from './views/StockReport.jsx';

export const VIEWS = {
  summary: [Summary, summaryCsv],
  tax: [Tax, taxCsv],
  products: [Products, productsCsv],
  categories: [Categories, categoriesCsv],
  payments: [Payments, paymentsCsv],
  discounts: [Discounts, discountsCsv],
  returns: [Returns, returnsCsv],
  customers: [Customers, customersCsv],
  locations: [Locations, locationsCsv],
  branches: [Branches, branchesCsv],
  cashiers: [Cashiers, cashiersCsv],
  stock: [Stock, stockCsv],
};
