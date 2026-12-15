// Permission catalogue. Keys are stored on Role.permissions; "*" grants everything.

export const PERMISSION_GROUPS = [
  {
    label: "ড্যাশবোর্ড ও রিপোর্ট",
    permissions: [
      { key: "dashboard:view", label: "ড্যাশবোর্ড দেখা" },
      { key: "reports:view", label: "রিপোর্ট দেখা ও এক্সপোর্ট" },
      // single reports, for a role without reports:view (reports:view opens these too)
      { key: "reports.daily_milling:view", label: "ডেইলি ধান ভাঙানো হিসাব দেখা", hint: "অটো রাইস মিল ব্যবসায় — দিনের মিলিং ব্যাচ, ধান ও উৎপাদিত চাল/উপজাত (প্রিন্ট ও Excel সহ)" },
      { key: "reports.daily_stock:view", label: "দৈনিক স্টক রিপোর্ট দেখা", hint: "পূর্বের মজুদ, উৎপাদন/ক্রয়, বিক্রয়/ব্যবহার ও আজকের মজুদ (প্রিন্ট ও Excel সহ)" },
      { key: "reports.ledger:view", label: "লেজার/খতিয়ান স্টেটমেন্ট দেখা", hint: "হিসাব খাতের তালিকা ও প্রতিটি খাতের খতিয়ান স্টেটমেন্ট, লেজার রিপোর্ট" },
      { key: "reports.ledger:print", label: "লেজার/খতিয়ান স্টেটমেন্ট প্রিন্ট ও এক্সপোর্ট", hint: "খতিয়ানের প্রিন্ট, Excel ও CSV — খতিয়ান দেখার অনুমতিও লাগবে" },
    ],
  },
  {
    // business type GROCERY only (module SUPERSHOP): the role form hides the group elsewhere, saving drops the keys, auth blocks them
    label: "সুপারশপ POS",
    module: "SUPERSHOP",
    permissions: [
      { key: "pos:sell", label: "POS কাউন্টার — বিক্রয়, রিটার্ন ও নিজের শিফট", hint: "সেলসম্যান: বারকোড স্ক্যান করে বিল, নিজের শিফট চালু/বন্ধ, রিসিট প্রিন্ট, বিল ও রিটার্ন দেখা" },
      { key: "pos:manage", label: "POS ব্যবস্থাপনা — পণ্য, ক্রয়, উৎপাদন, ক্যাশ", hint: "হিসাবরক্ষক: পণ্য ও সরবরাহকারী, ক্রয়, উৎপাদন, স্টক সমন্বয়, POS ক্যাশ বুক, মূল ক্যাশ থেকে নেওয়া/ফেরত, খরচ" },
      { key: "pos:reports", label: "POS দৈনিক ও মাসিক রিপোর্ট", hint: "মোট বিক্রি, ক্যাশ, ক্রয়, উৎপাদন ও লাভ — দিন ও মাসভিত্তিক" },
    ],
  },
  {
    // business type RENTED_MILL only (module RENTED_MILL): the role form hides the group elsewhere, saving drops the keys, auth blocks them.
    // Where each one opens: RENTED_MILL_ACCESS below and resolveRentedMillRole in src/lib/rented-mill.ts.
    label: "ভাড়া অটো মিল ব্যবস্থাপনা",
    module: "RENTED_MILL",
    permissions: [
      { key: "rented_mill:view", label: "ভাড়া অটো মিল দেখা (View Rented Mill)", hint: "ড্যাশবোর্ড, খতিয়ান ও রিপোর্ট শুধু দেখা" },
      { key: "rented_mill:manage", label: "ধান ক্রয়, হাস্কিং ও বিক্রি এন্ট্রি (Create/Edit Rented Mill Transactions)", hint: "ধান প্রাপ্তি, ছাটাই, বিল, ভুষি/কুঁড়া বিক্রয়, খরচ ও পেমেন্ট এন্ট্রি; অনুমোদনের আগের এন্ট্রি সম্পাদনা" },
      { key: "rented_mill:approve", label: "মালিক অনুমোদন ও মূল হিসাবে সেটেলমেন্ট (Approve & Settle / Profit Settlement)", hint: "এন্ট্রি অনুমোদন/বাতিল, অনুমোদিত এন্ট্রি সম্পাদনা, লাভ-ক্ষতি বণ্টন (সেটেলমেন্ট)" },
      { key: "rented_mill:partner", label: "পার্টনার ভিউ-অনলি অ্যাক্সেস (Partner View-Only)", hint: "পার্টনার হিসেবে শুধু দেখা — কোনো এন্ট্রি, পরিবর্তন বা মুছা নয়" },
    ],
  },
  {
    // business type COMPANY_DEPOT only (module COMPANY_DEPOT): the role form hides the group elsewhere, saving drops the keys, auth blocks them.
    // Where each one opens: COMPANY_DEPOT_ACCESS below.
    label: "ডিপো কমিশন ও ব্যয় হিসাব",
    module: "COMPANY_DEPOT",
    permissions: [
      { key: "company_depot:view", label: "ডিপো কমিশন ও ব্যয় হিসাব দেখা (View)", hint: "ড্যাশবোর্ড, কমিশন ও ব্যয়ের তালিকা, লাভ-ক্ষতি রিপোর্ট দেখা, প্রিন্ট ও Excel" },
      { key: "company_depot:entry", label: "কমিশন ও ব্যয় এন্ট্রি জমা (Entry / Submit)", hint: "কমিশন ও ব্যয়ের এন্ট্রি জমা দেওয়া। অনুমোদন-অনুমতি না থাকলে এন্ট্রি 'অপেক্ষমান' থাকে, মালিক অনুমোদন করলে তবেই মূল হিসাবে যোগ হয়" },
      { key: "company_depot:approve", label: "অপেক্ষমান লেনদেন অনুমোদন / বাতিল (Approve / Reject)", hint: "হিসাবরক্ষকের জমা দেওয়া অপেক্ষমান কমিশন ও ব্যয় অনুমোদন করা বা বাতিল করা। এই অনুমতি থাকলে নিজের এন্ট্রি সরাসরি মূল হিসাবে যোগ হয়" },
      { key: "company_depot:manage", label: "এন্ট্রি সম্পাদনা ও মুছা (Manage)", hint: "অনুমোদিত যেকোনো কমিশন বা ব্যয় এন্ট্রি সংশোধন ও মুছে ফেলা" },
    ],
  },
  {
    label: "লেনদেন ভেরিফিকেশন ও অডিট",
    permissions: [
      {
        key: "can_verify_transactions",
        label: "লেনদেন যাচাই ও অনুমোদন",
        hint: "অপেক্ষমাণ সকল লেনদেন (বিক্রয়, ক্রয়, পেমেন্ট, রিসিপ্ট) অনুমোদন বা ভেরিফাই করার ক্ষমতা",
      },
      {
        key: "can_reject_transactions",
        label: "লেনদেন বাতিল / রিজেক্ট",
        hint: "অপেক্ষমাণ লেনদেন বাতিল (Reject / Rollback) করার অনুমতি",
      },
      {
        key: "can_unverify_transactions",
        label: "অনুমোদিত লেনদেন পুনরায় খোলা / Unverify",
        hint: "ভুল সংশোধনের জন্য ইতোমধ্যে ভেরিফাইড লেনদেন আনলক করার বিশেষ অনুমতি",
      },
      {
        key: "view_approval_queue",
        label: "অপেক্ষমাণ লেনদেন কিউ ও ড্যাশবোর্ড উইজেট দেখা",
        hint: "ড্যাশবোর্ডে আনভেরিফাইড কাউন্টার এবং অনুমোদন কিউ পেজে প্রবেশের অধিকার",
      },
    ],
  },
  {
    label: "বিক্রয় ও বিক্রয় ফেরত",
    permissions: [
      { key: "sales:view", label: "বিক্রয় দেখা" },
      { key: "sales:create", label: "বিক্রয় তৈরি" },
      { key: "sales:edit", label: "বিক্রয় সম্পাদনা" },
      { key: "sales:delete", label: "বিক্রয় মুছা" },
      {
        key: "depot_delivery_view",
        label: "ডিপো ডেলিভারি চালান দেখা",
        hint: "ডিপো ডেলিভারি চালান তালিকা, বিস্তারিত ও প্রিন্ট দেখার অধিকার",
      },
      {
        key: "depot_delivery_create",
        label: "ডিপো ডেলিভারি চালান তৈরি",
        hint: "নতুন ডিপো ডেলিভারি চালান (ডিও রিলিজ ও মার্কেট সেলস) তৈরি ও সম্পাদনা",
      },
      {
        key: "depot_delivery_verify",
        label: "ডিপো ডেলিভারি চালান অনুমোদন",
        hint: "ডিপো ডেলিভারি চালানের ভেরিফিকেশন ও অনুমোদন",
      },
    ],
  },
  {
    label: "ক্রয় ও ক্রয় ফেরত",
    permissions: [
      { key: "purchases:view", label: "ক্রয় দেখা" },
      { key: "purchases:create", label: "ক্রয় তৈরি" },
      { key: "purchases:edit", label: "ক্রয় সম্পাদনা" },
      { key: "purchases:delete", label: "ক্রয় মুছা" },
    ],
  },
  {
    label: "রিসিপ্ট, পেমেন্ট ও জার্নাল",
    permissions: [
      { key: "vouchers:view", label: "ভাউচার দেখা" },
      { key: "vouchers:create", label: "ভাউচার তৈরি" },
      { key: "vouchers:edit", label: "ভাউচার সম্পাদনা" },
      { key: "vouchers:delete", label: "ভাউচার মুছা" },
    ],
  },
  {
    label: "খরচ ও ব্যয় ব্যবস্থাপনা",
    permissions: [
      {
        key: "expense:view",
        label: "খরচের তালিকা ও ভাউচার দেখা",
        hint: "সকল সাধারণ ও ডিপো খরচের খতিয়ান দেখা",
      },
      {
        key: "expense:create",
        label: "নতুন খরচ এন্ট্রি তৈরি",
        hint: "দৈনিক খরচ, পরিবহন বা মজুরি ভাউচার তৈরি",
      },
      {
        key: "expense:edit",
        label: "খরচ ভাউচার সম্পাদনা",
        hint: "অনুমোদনের পূর্বে খরচের ভুল সংশোধন",
      },
      {
        key: "expense:delete",
        label: "খরচ ভাউচার বাতিল/মুছে ফেলা",
        hint: "অপ্রয়োজনীয় বা ভুল খরচ ভাউচার ডিলিট করা",
      },
      {
        key: "expense:approve",
        label: "খরচ অনুমোদন (Expense Approval)",
        hint: "ম্যানেজার বা এডমিন কর্তৃক খরচ চূড়ান্ত অনুমোদন",
      },
      {
        key: "expense:category_manage",
        label: "খরচের খাত/ক্যাটাগরি তৈরি ও নিয়ন্ত্রণ",
        hint: "নতুন খরচের হেড বা খতিয়ান তৈরি",
      },
      {
        key: "expense:max_limit_override",
        label: "সর্বোচ্চ সীমার অতিরিক্ত খরচ এন্ট্রি",
        hint: "নির্ধারিত লিমিটের বেশি অঙ্কের খরচ এন্ট্রি করার বিশেষ ক্ষমতা",
      },
    ],
  },
  {
    label: "সাধারণ অনুমতি (লেনদেন)",
    permissions: [
      {
        key: "transaction:change_date",
        label: "লেনদেনের তারিখ পরিবর্তন করার অনুমতি (পেছনের/সামনের তারিখে এন্ট্রি)",
        hint: "না থাকলে বিক্রয়, ক্রয়, ফেরত, রিসিপ্ট, পেমেন্ট, খরচ, জার্নাল, স্টক জার্নাল, ধান ক্রয়, উৎপাদন ও বেতন পরিশোধে তারিখ লক থাকবে — নতুন এন্ট্রি শুধু আজকের তারিখে, আর সম্পাদনায় আগের তারিখই থাকবে",
      },
    ],
  },
  {
    label: "হিসাব (লেজার)",
    permissions: [
      { key: "accounts:view", label: "লেজার ও হিসাব দেখা" },
      { key: "accounts:manage", label: "হিসাব খাত ব্যবস্থাপনা" },
      // a restriction, not a grant: applies only when ticked explicitly (never through "*" / the Owner)
      {
        key: "accounts:assigned_only",
        label: "শুধু নির্ধারিত হিসাব খাত দেখতে পারবে",
        hint: "টিক দিলে এই রোলের ব্যবহারকারী শুধু তার জন্য নির্ধারিত হিসাব খাতের লেনদেন, লেজার ও ভাউচার দেখতে পারবেন (ব্যবহারকারী সম্পাদনা পেজে হিসাব খাত নির্ধারণ করুন)",
      },
    ],
  },
  {
    label: "পণ্য ও মজুদ",
    permissions: [
      { key: "inventory:view", label: "পণ্য ও স্টক দেখা" },
      { key: "inventory:manage", label: "পণ্য, ক্যাটাগরি, ব্র্যান্ড, ইউনিট ব্যবস্থাপনা" },
      { key: "stock:adjust", label: "স্টক জার্নাল (সমন্বয়)" },
      {
        key: "view_stock_valuation",
        label: "FIFO ও সর্বশেষ বিক্রয় দরে স্টক মূল্যায়ন দেখা",
        hint: "কাঁচামালের FIFO গড় দর ও উৎপাদিত পণ্যের সর্বশেষ বিক্রয় দরে স্টক মূল্যায়ন",
      },
    ],
  },
  {
    label: "কাস্টমার ও সরবরাহকারী",
    permissions: [
      { key: "customers:view", label: "কাস্টমার দেখা" },
      { key: "customers:manage", label: "কাস্টমার ব্যবস্থাপনা" },
      { key: "suppliers:view", label: "সরবরাহকারী দেখা" },
      { key: "suppliers:manage", label: "সরবরাহকারী ব্যবস্থাপনা" },
      // restrictions, not grants: they apply only when ticked explicitly (never through "*" / the Owner)
      {
        key: "customers:assigned_only",
        label: "শুধু নির্ধারিত কাস্টমার দেখতে পারবে",
        hint: "টিক দিলে এই রোলের ব্যবহারকারী শুধু তার জন্য নির্ধারিত কাস্টমারদের তথ্য, বিক্রয়, লেজার ও রিপোর্ট দেখবেন (ব্যবহারকারী সম্পাদনা পেজে কাস্টমার নির্ধারণ করুন)",
      },
      {
        key: "suppliers:assigned_only",
        label: "শুধু নির্ধারিত সরবরাহকারী দেখতে পারবে",
        hint: "টিক দিলে শুধু নির্ধারিত সরবরাহকারীদের তথ্য, ক্রয়, লেজার ও রিপোর্ট দেখা যাবে",
      },
    ],
  },
  {
    // salary data is sensitive: none of these is part of any default role except the Owner
    label: "বেতন (Payroll)",
    permissions: [
      { key: "payroll:view", label: "কর্মচারী, বেতন, পে-স্লিপ ও বেতন রিপোর্ট দেখা" },
      { key: "payroll:manage", label: "কর্মচারী, বেতন কাঠামো, উপাদান ও বেতন সেটিং ব্যবস্থাপনা" },
      { key: "payroll:attendance", label: "হাজিরা ও ওভারটাইম এন্ট্রি (বেতন দেখা ছাড়া)" },
      { key: "payroll:process", label: "মাসিক বেতন হিসাব, পোস্ট (চূড়ান্ত) ও পোস্টিং বাতিল" },
      { key: "payroll:pay", label: "বেতন পরিশোধ এবং অগ্রিম/ঋণ প্রদান" },
    ],
  },
  {
    label: "এসএমএস",
    permissions: [
      { key: "sms:view", label: "এসএমএস ড্যাশবোর্ড ও লগ দেখা" },
      { key: "sms:send", label: "একক / নির্বাচিত কাস্টমারকে এসএমএস পাঠানো" },
      { key: "sms:bulk", label: "বাল্ক ও গ্রুপ এসএমএস পাঠানো" },
      { key: "sms:manage", label: "এসএমএস সেটিং ও টেমপ্লেট" },
    ],
  },
  {
    label: "প্রশাসন",
    permissions: [
      { key: "users:manage", label: "ব্যবহারকারী ব্যবস্থাপনা" },
      { key: "roles:manage", label: "রোল ও অনুমতি ব্যবস্থাপনা" },
      { key: "business:manage", label: "ব্যবসা সেটিং" },
      { key: "backup:manage", label: "ব্যাকআপ" },
      { key: "audit:view", label: "অডিট লগ দেখা" },
    ],
  },
  {
    label: "উৎপাদন (রেসিপি / BOM)",
    permissions: [
      { key: "production:view", label: "রেসিপি, উৎপাদন এন্ট্রি ও উৎপাদন ব্যয় দেখা" },
      { key: "production:manage", label: "রেসিপি এবং উৎপাদন এন্ট্রি তৈরি, সম্পাদনা ও মুছা" },
    ],
  },
  {
    // business type AUTO_RICE_MILL only (module RICE_MILL: the role form hides the group elsewhere, saving drops the keys and
    // auth blocks them). Each key opens its rice-mill screens beside the general key they used before, so existing roles
    // keep working. Where each one opens: RICE_MILL_ACCESS in src/lib/rice-mill.ts.
    label: "অটো রাইস মিল ব্যবস্থাপনা",
    module: "RICE_MILL",
    permissions: [
      { key: "auto_rice_mill.procurement:view", label: "ধান ক্রয় ও স্কেল ওজন দেখা", hint: "ধান ক্রয়ের ওজন স্লিপ তালিকা ও স্লিপ" },
      { key: "auto_rice_mill.procurement:create", label: "ধান ক্রয় ও স্কেল ওজন এন্ট্রি ও সম্পাদনা", hint: "নতুন ধান ক্রয় (ওজন স্লিপ) এন্ট্রি ও সম্পাদনা" },
      { key: "auto_rice_mill:bag_return:view", label: "খালি বস্তা ফেরত তালিকা ও খতিয়ান দেখা", hint: "সরবরাহকারীর বস্তা দেনা-পাওনা ও পূর্বের ফেরত তালিকা দেখার অনুমতি" },
      { key: "auto_rice_mill:bag_return:create", label: "খালি বস্তা ফেরত এন্ট্রি ও চালান তৈরি", hint: "সরবরাহকারীকে চটের ও প্লাস্টিক বস্তা ফেরত দিয়ে চালান প্রিন্ট করার অনুমতি" },
      { key: "auto_rice_mill.milling:view", label: "ধান প্রসেসিং / মিলিং ব্যাচ দেখা", hint: "মিলিং ব্যাচ, রেসিপি ও ব্যাচ চালান" },
      { key: "auto_rice_mill.milling:create", label: "মিলিং ব্যাচ তৈরি ও সম্পাদনা", hint: "নতুন মিলিং ব্যাচ ও রেসিপি তৈরি, সম্পাদনা ও মুছা" },
      { key: "auto_rice_mill.inventory:view", label: "চাল ও উপজাত স্টক দেখা", hint: "ধান, চাল, কুঁড়া, ভূসি ও খুদের মজুদ" },
      { key: "auto_rice_mill.sales:view", label: "চাল ও উপজাত বিক্রয় দেখা", hint: "চাল ও কুঁড়া/ভূসি বিক্রয়ের তালিকা ও ইনভয়েস" },
      { key: "auto_rice_mill.sales:create", label: "চাল ও উপজাত বিক্রয় এন্ট্রি", hint: "নতুন বিক্রয় ইনভয়েস তৈরি" },
    ],
  },
  {
    // business type DEPOT only (the role form hides the group elsewhere). A role with only these keys works the
    // depot alone: depot dashboard, challans, stock in, market collection and depot reports — no ledgers,
    // general vouchers, profit & loss or settings. Where each one opens: DEPOT_ACCESS in src/lib/depot.ts.
    label: "ডিপো ব্যবস্থাপনা",
    depotOnly: true,
    permissions: [
      { key: "depot:view", label: "ড্যাশবোর্ড ও চালান দেখা", hint: "ডিপো ড্যাশবোর্ড, ডেলিভারি চালান তালিকা ও চালান প্রিন্ট" },
      { key: "depot:delivery_manage", label: "ডেলিভারি চালান তৈরি ও সম্পাদন", hint: "ডিও রিলিজ ও মার্কেট সেলস চালান তৈরি, সম্পাদনা ও মুছা (চালান থেকে নতুন ডিলারও)" },
      { key: "depot:dealers_manage", label: "ডিলার তালিকা ও ব্যবস্থাপনা (প্রতিষ্ঠান/মালিকের তথ্যসহ)", hint: "ডিলার তৈরি, সম্পাদনা (প্রতিষ্ঠানের নাম, মালিকের নাম, রুট…), নিষ্ক্রিয়/মুছা; ডিলারের প্রোফাইল ও লেজার" },
      { key: "depot:products_manage", label: "ডিপো পণ্য তালিকা ও ব্যবস্থাপনা", hint: "ডিপো (ডিলারি) পণ্য তৈরি, সম্পাদনা, নিষ্ক্রিয়/মুছা — ডিপি, ডিলার রেট, কমিশন ও ডিপো স্টক" },
      { key: "depot:stock_in", label: "স্টক ইন — কোম্পানি থেকে প্রাপ্তি", hint: "কোম্পানি থেকে পণ্য গ্রহণ (ফ্রি সহ) এন্ট্রি ও দেখা" },
      { key: "depot:stock_adjust", label: "স্টক সমন্বয় (ডিপো)", hint: "ডিপোর পণ্যের ঘাটতি/উদ্বৃত্ত/ক্ষতি সমন্বয় — না থাকলে মেনু ও পেজ বন্ধ" },
      { key: "depot:collection_create", label: "মার্কেট কালেকশন এন্ট্রি", hint: "ডিলারদের কাছ থেকে টাকা আদায় এবং কোম্পানির কমিশন আদায়/সমন্বয়" },
      { key: "depot:company_payment", label: "কোম্পানিকে পেমেন্ট", hint: "স্টকের দাম বাবদ কোম্পানিকে পরিশোধ (ডিপোর ক্যাশ থেকে)" },
      { key: "depot:expense_manage", label: "ডিপো খরচ এন্ট্রি ও তালিকা", hint: "ডিপো ক্যাশ থেকে খরচ (ভাড়া, লেবার, পরিবহন…) এন্ট্রি, সম্পাদনা ও তালিকা — না থাকলে মেনু ও পেজ বন্ধ" },
      { key: "depot:reports_view", label: "কোম্পানি কমিশন ও মার্কেট বাকি রিপোর্ট", hint: "কোম্পানি কমিশন হিসাব ও রিপোর্ট, রুটভিত্তিক মার্কেট বাকি" },
      { key: "depot:register_view", label: "ডেলিভারি রেজিস্টার দেখা ও এক্সপোর্ট", hint: "ডেলিভারি রেজিস্টার, চালান তালিকার প্রিন্ট ও Excel" },
      { key: "depot:scheme_manage", label: "ফ্রি স্কিম রিপোর্ট", hint: "কোম্পানি থেকে প্রাপ্ত ও ডিলারদের দেওয়া ফ্রি পণ্যের হিসাব" },
      { key: "depot:company_ledger", label: "কোম্পানি লেজার (ডিপো)", hint: "কোম্পানির সাথে ডিপোর লেনদেন ও চলমান দেনা" },
      { key: "depot:profit_loss", label: "ডিপো লাভ-ক্ষতি", hint: "শুধু ডিপো হিসাবের আয়-ব্যয় ও নিট লাভ" },
      { key: "depot:cashbook", label: "ডিপো ক্যাশ বুক", hint: "ডিপো হিসাবের নগদ প্রাপ্তি ও প্রদান" },
    ],
  },
  {
    label: "সাবস্ক্রিপশন ও বিলিং",
    permissions: [
      { key: "billing:view", label: "প্ল্যান, মেয়াদ, পেমেন্ট ও ইনভয়েস দেখা" },
      { key: "billing:manage", label: "প্ল্যান আপগ্রেড, নবায়ন ও পেমেন্ট করা" },
    ],
  },
] as const;

export type Permission = (typeof PERMISSION_GROUPS)[number]["permissions"][number]["key"] | "vouchers:verify";

export const ALL_PERMISSIONS: Permission[] = [
  ...PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.key)),
  "vouchers:verify",
];

export function isPermission(value: string): value is Permission {
  return (ALL_PERMISSIONS as string[]).includes(value);
}

/**
 * "!key" entries block a permission even for "*" — used for permissions of switched-off features
 * (see src/lib/features.ts), so every existing check refuses them without further changes.
 */
export function hasPermission(granted: readonly string[], required: Permission | readonly Permission[]): boolean {
  // a list means "any of these" (e.g. a depot page: the depot permission or the general one)
  if (typeof required !== "string") return required.some((r) => hasPermission(granted, r));
  if (granted.includes(`!${required}`)) return false;
  if (granted.includes("*") || granted.includes(required)) return true;
  // Aliases / fallback logic for verification permissions
  if (required === "vouchers:verify" && granted.includes("can_verify_transactions")) return true;
  if (required === "can_verify_transactions" && granted.includes("vouchers:verify")) return true;
  if (required === "view_approval_queue" && (granted.includes("can_verify_transactions") || granted.includes("vouchers:verify"))) return true;
  if (required === "depot_delivery_verify" && (granted.includes("can_verify_transactions") || granted.includes("vouchers:verify"))) return true;
  if (required === "auto_rice_mill:bag_return:view" && granted.includes("auto_rice_mill:bag_return:create")) return true;
  return false;
}

/** The single-report keys: each opens its report beside the general key. */
export const REPORT_ACCESS = {
  dailyMilling: ["reports.daily_milling:view", "reports:view"],
  dailyStock: ["reports.daily_stock:view", "reports:view"],
  /** chart of accounts list and a ledger's statement (/accounts, /accounts/[id]) */
  ledgerView: ["reports.ledger:view", "accounts:view"],
  /** the statement's print button (and printing it) */
  ledgerPrint: ["reports.ledger:print", "accounts:view"],
  /** the statement's Excel / CSV and the ledger report */
  ledgerExport: ["reports.ledger:print", "reports:view"],
  ledgerReport: ["reports.ledger:view", "reports:view"],
  /** stock valuation report and dashboard valuation card */
  stockValuation: ["view_stock_valuation", "reports:view"],
} as const satisfies Record<string, readonly Permission[]>;

/** The auto rice mill group's keys (module RICE_MILL only). */
export const SUPERSHOP_PERMISSIONS: Permission[] = PERMISSION_GROUPS.flatMap((g) => ("module" in g && g.module === "SUPERSHOP" ? g.permissions.map((p) => p.key) : []));
export const RICE_MILL_PERMISSIONS: Permission[] = PERMISSION_GROUPS.flatMap((g) => ("module" in g && g.module === "RICE_MILL" ? g.permissions.map((p) => p.key) : []));

export const RENTED_MILL_PERMISSIONS: Permission[] = PERMISSION_GROUPS.flatMap((g) => ("module" in g && g.module === "RENTED_MILL" ? g.permissions.map((p) => p.key) : []));

/** Any of the rented-mill keys opens its screens (read access); the action rules sit in resolveRentedMillRole. */
export const RENTED_MILL_ACCESS = {
  view: ["rented_mill:view", "rented_mill:manage", "rented_mill:approve", "rented_mill:partner"],
} as const satisfies Record<string, readonly Permission[]>;

export const COMPANY_DEPOT_PERMISSIONS: Permission[] = PERMISSION_GROUPS.flatMap((g) => ("module" in g && g.module === "COMPANY_DEPOT" ? g.permissions.map((p) => p.key) : []));

/** ডিপো কমিশন ও ব্যয় হিসাব: each list means "any of" — a higher key also opens what the lower ones do. */
export const COMPANY_DEPOT_ACCESS = {
  view: ["company_depot:view", "company_depot:entry", "company_depot:approve", "company_depot:manage"],
  entry: ["company_depot:entry", "company_depot:approve", "company_depot:manage"],
  approve: ["company_depot:approve"],
  manage: ["company_depot:manage"],
} as const satisfies Record<string, readonly Permission[]>;

/** The depot permission group's keys (business type DEPOT only). */
export const DEPOT_PERMISSIONS: Permission[] = PERMISSION_GROUPS.flatMap((g) => ("depotOnly" in g && g.depotOnly ? g.permissions.map((p) => p.key) : []));

/** The expense management permissions. */
export const EXPENSE_PERMISSIONS: Permission[] = PERMISSION_GROUPS.find((g) => g.label === "খরচ ও ব্যয় ব্যবস্থাপনা")?.permissions.map((p) => p.key) ?? [];

export const EXPENSE_ACCESS = {
  view: ["expense:view", "reports:view", "vouchers:view"] as readonly Permission[],
  create: ["expense:create", "vouchers:create"] as readonly Permission[],
  edit: ["expense:edit", "vouchers:edit"] as readonly Permission[],
  delete: ["expense:delete", "vouchers:delete"] as readonly Permission[],
  approve: ["expense:approve", "can_verify_transactions", "vouchers:verify"] as readonly Permission[],
  categoryManage: ["expense:category_manage", "accounts:manage"] as readonly Permission[],
  maxLimitOverride: ["expense:max_limit_override"] as readonly Permission[],
} as const satisfies Record<string, readonly Permission[]>;
