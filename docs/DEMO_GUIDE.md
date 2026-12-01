# MedCore HMS: demo guide

MedCore HMS is a multi-hospital management system: each hospital's patients, staff and records are
kept separate, and every person sees only what their role allows.

- **Site:** https://medcore-hms-iyh5.onrender.com
- **Sign in:** https://medcore-hms-iyh5.onrender.com/login
- **Password:** every demo account below shares one password. It is not in this file: it is in
  `demo-access.local.md`, written by the demo setup on the project owner's computer, and is sent
  to you separately.

The site runs on a free hosting plan. If it has been idle, the first page can take a minute to
load; after that it is quick.

## Demo hospitals

| Hospital                                | Hospital code | What it contains                                                                                                                                       |
| --------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Sunrise Multispeciality Hospital (Demo) | `DEMOSUN`     | Fully populated: patients, appointments, consultations, prescriptions, lab results, pharmacy stock, bills, payments, an insurance claim, notifications |
| Greenfield Medical Centre (Demo)        | `DEMOGREEN`   | Staff accounts and a bookable doctor; no patients yet                                                                                                  |
| CityCare General Hospital (Demo)        | `DEMOCITY`    | Staff accounts and a bookable doctor; no patients yet                                                                                                  |

All names, people and records are fictional. Demo email addresses use the reserved domain
`demo.medcore.example`, which cannot receive real email.

## Accounts

### Start here

| Who                                    | Email                            | What you see                                                                                                                             |
| -------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Patient (product demo)**             | `ananya@demo.medcore.example`    | Ananya Sharma at Sunrise: her profile, past consultation, prescription, lab result, paid bill, an upcoming appointment and notifications |
| **Hospital administrator (evaluator)** | `evaluator@demo.medcore.example` | Sunrise administration: staff, departments, doctors, rooms, patients, appointments, invoices, tax settings, analytics                    |

### Sunrise Multispeciality Hospital (`DEMOSUN`)

| Role                                      | Name              | Email                                |
| ----------------------------------------- | ----------------- | ------------------------------------ |
| Hospital administrator                    | Priya Raman       | `admin@demo.medcore.example`         |
| Doctor (General Medicine)                 | Dr Meera Krishnan | `dr.meera@demo.medcore.example`      |
| Doctor (Paediatrics)                      | Dr Arjun Menon    | `dr.arjun@demo.medcore.example`      |
| Doctor (Cardiology)                       | Dr Kavya Iyer     | `dr.kavya@demo.medcore.example`      |
| Nurse                                     | Sneha Thomas      | `nurse@demo.medcore.example`         |
| Receptionist                              | Karthik Rao       | `reception@demo.medcore.example`     |
| Lab technician (senior; approves results) | Deepa Joseph      | `lab@demo.medcore.example`           |
| Lab technician                            | Imran Sheikh      | `lab.assistant@demo.medcore.example` |
| Pharmacist                                | Anil Kumar        | `pharmacy@demo.medcore.example`      |
| Accountant                                | Neha Kapoor       | `accounts@demo.medcore.example`      |
| Patient                                   | Rahul Verma       | `rahul@demo.medcore.example`         |

### Greenfield Medical Centre (`DEMOGREEN`) and CityCare General Hospital (`DEMOCITY`)

Each has the same set of roles. Replace `<h>` with `greenfield` or `citycare`:

| Role                                        | Email                                |
| ------------------------------------------- | ------------------------------------ |
| Hospital administrator                      | `admin.<h>@demo.medcore.example`     |
| Doctor (bookable every day, 09:00 to 18:00) | `doctor.<h>@demo.medcore.example`    |
| Nurse                                       | `nurse.<h>@demo.medcore.example`     |
| Receptionist                                | `reception.<h>@demo.medcore.example` |
| Lab technician (senior)                     | `lab.<h>@demo.medcore.example`       |
| Pharmacist                                  | `pharmacy.<h>@demo.medcore.example`  |
| Accountant                                  | `accounts.<h>@demo.medcore.example`  |

## Register a new patient yourself

1. Open https://medcore-hms-iyh5.onrender.com/register.
2. Enter a hospital code from the table above, for example `DEMOGREEN`. Patients receive this code
   from their hospital; an unknown code is refused with "No active hospital uses this code".
3. Fill in your details and a password (at least 10 characters, with a letter and a number).
4. Verify the email address, then sign in. The new patient belongs to that hospital only.

## Suggested demonstration (about 15 minutes)

1. **Patient view.** Sign in as `ananya@demo.medcore.example`: health record, appointments (one
   upcoming), prescriptions, lab reports, bills (paid) and notifications.
2. **Reception.** Sign in as `reception@demo.medcore.example`: appointments, patient search, book a
   visit, collect a payment on an issued bill.
3. **Doctor.** Sign in as `dr.meera@demo.medcore.example`: today's appointments, a patient chart,
   consultation notes, diagnosis, prescription and lab orders.
4. **Laboratory.** Sign in as `lab@demo.medcore.example`: samples, results and approval.
5. **Pharmacy.** Sign in as `pharmacy@demo.medcore.example`: prescription queue, dispensing, stock
   and expiry alerts.
6. **Billing.** Sign in as `accounts@demo.medcore.example`: invoices, discounts, payments, cash
   reconciliation and the insurance (TPA) claim.
7. **Administration.** Sign in as `evaluator@demo.medcore.example`: staff, departments, doctors,
   rooms and analytics.
8. **Separate hospitals.** Sign in as `admin.greenfield@demo.medcore.example`: none of Sunrise's
   patients or records are visible.

## Known limitations

- Online card and UPI payments are not enabled on this deployment; payments are recorded as cash.
- Email and text messages are sent only if the deployment has a mail and SMS provider configured.
- Greenfield and CityCare have no tax settings yet, so their bills cannot be issued until an
  administrator confirms the tax settings.
- The Sunrise history is dated on the day the demo was set up.
