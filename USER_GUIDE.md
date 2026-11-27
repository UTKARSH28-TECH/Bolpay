# BolPay — User Guide

BolPay records what your shop sells, stocks, lends, buys and spends. It records payments you tell it about; it never checks them with a bank.

## 1. Start and sign in

1. Double-click `START_BOLPAY.bat` (setup the first time: [README.md](README.md)). The browser opens http://localhost:5173.
2. Choose **Create an account**: your name, email and password.
3. Enter your shop's name and type. This opens the Dashboard.

There is no password reset yet. Keep the password safe.

## 2. Add your products (Inventory)

**Inventory → Add product.** Enter name, unit, selling price, current stock and the low-stock level.

- **Aliases** are the words you say: for "Parle-G" add `parle ji`. For Hindi speech add Hindi spellings.
- **Cost price** is optional but needed for the profit estimate and stock value.
- **Barcode** lets you sell by scanning.
- Use **Adjust stock** for damage, counting or corrections. Each change keeps a history.

## 3. Bill a customer

**Voice POS:** press **Start Recording**, say for example "do Parle-G aur ek chai", press **Stop Recording**. Or type in **Type instead**, or use **Add item manually**.

- Items BolPay is unsure of wait under review. Nothing uncertain is added without your press.
- **Scan & Sell:** point the camera at a barcode, or type the number. Phone cameras need HTTPS.

Then check the bill:

1. Change quantities or remove items; add a discount if wanted.
2. Choose cash, UPI, card, khata (credit, needs a customer) or split the amount.
3. For UPI, add your UPI ID in **Settings** to show a QR code. Look at your bank or UPI app before marking it received. **Open customer screen** gives a second window for the customer.
4. Press **Confirm & Save Sale**. Stock is reduced and a receipt can be printed.

If the connection drops while saving, press save again: the same bill is not recorded twice.

## 4. Past sales and mistakes

**Transactions** lists every sale; **BolPay Recall** finds a bill quickly. The owner can open a sale and choose **Reverse sale** (stock returns, the record stays) and **Record refund** (what you handed back). Part of a sale cannot be returned: reverse it and bill again.

## 5. Customers and khata

**Customers & Khata → Add customer.** Sell on credit by choosing the customer at checkout.

- **Record payment** when they pay you.
- **Statement** prints or downloads the account for any dates.
- **Correct balance** (owner) enters an opening balance or fixes a wrong entry. It adds a line with your reason; nothing is erased.

## 6. Suppliers and purchases (owner)

1. **Suppliers → Add supplier.**
2. **Purchases → New purchase:** supplier, date, invoice number, products, quantity and unit cost, any discount and what you paid now. Review, then **Confirm & add stock**. Stock goes up once.
3. **Pay supplier** records later payments (cash, UPI or bank).
4. **Statement** and **Correct balance** work as for customers.

A wrong purchase can be reversed if the stock it added is still there. A purchase does not change the product's cost or selling price; edit the product if the price changed.

## 7. Expenses (owner)

**Expenses → Add expense** for rent, electricity, salaries and so on. Stock you buy belongs under Purchases, not here. Search and filter by category and date. **Edit** keeps the old values; **Cancel** removes the amount from totals but keeps the record and your reason.

## 8. See how the shop is doing (owner)

- **Dashboard:** today's sales, bills, top products and recent sales.
- **Analytics:** today, 7 days, 30 days or your own dates: sales, expenses, purchases, payment methods, best and non-selling products, stock value, money owed both ways.
- **Estimated profit** is sales minus the cost of goods sold and expenses. It covers only products with a cost price and says how much of your sales that is. It is not your accounting profit.
- **Restock Intelligence:** what is low or likely to run out within a week, with the reason.
- **Reports:** eleven reports, searchable, with **CSV** and **Print**.
- **Ask BolPay AI:** ask in English or Hinglish, or press a suggested question. It answers by fixed rules from your records; it is not a chatbot and does not understand every sentence.

Staff accounts can bill, search sales, manage customers and see today's analytics. They cannot see costs, suppliers, expenses, reports or the assistant. (There is no screen yet for adding staff.)

## 9. On a phone

The bottom bar has Home, Speak, Scan and Bills; the menu has the rest. When BolPay is served over HTTPS (or on the same computer), the browser can **install** it as an app.

BolPay needs its server. Without it nothing is billed or saved, and nothing is queued for later. Voice input also needs internet.

## 10. Back up

In the `server` folder:

```powershell
node scripts/backup.js
```

It writes a folder under `backups\`. Copy it somewhere safe and private: it contains customer details and password hashes. Restoring: [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).
