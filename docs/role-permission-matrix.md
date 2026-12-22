# Role and permission matrix

| Permission | Super Admin | Admin | Staff | User |
|---|---|---|---|---|
| users.read · Inspect permitted user accounts | Yes | Yes | — | — |
| users.create · Invite users | Yes | Yes | — | — |
| users.update · Update permitted accounts | Yes | Yes | — | — |
| users.delete · Deactivate permitted accounts | Yes | Yes | — | — |
| roles.manage · Manage roles and assignments | Yes | — | — | — |
| permissions.manage · Edit role permissions | Yes | — | — | — |
| dashboard.view · View a permission-aware dashboard | Yes | Yes | Yes | — |
| analytics.view · View aggregate analytics | Yes | Yes | — | — |
| reports.export · Export authorized reports | Yes | Yes | — | — |
| settings.manage · Manage store settings | Yes | — | — | — |
| audit.read · Read security and administrative audit events | Yes | — | — | — |
| records.approve · Approve assigned requests | Yes | Yes | Yes | — |
| catalog.read · View inventory management | Yes | Yes | Yes | — |
| catalog.write · Manage saree catalog | Yes | Yes | — | — |
| inventory.manage · Adjust inventory | Yes | Yes | — | — |
| orders.read · Read order requests | Yes | Yes | — | — |
| orders.update · Update order status | Yes | Yes | — | — |
| categories.manage · Manage categories | Yes | Yes | — | — |
| tasks.manage · Assign operational requests | Yes | Yes | — | — |
| notifications.manage · Send administrative announcements | Yes | — | — | — |

All signed-in users have ownership-scoped account, cart, wishlist, order history and notification access. Guests can browse public pages and use a guest cart. Custom roles combine the permissions above.
