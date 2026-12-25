# UniFi

81 tools today. They use 24 of the 79 calls in the API. Worth adding: **3 tools,** 2 that look and 1 that changes something. **Covered well.** It's about the network at home, so it only helps a runner that sets up something there.

Read on December 25, 2026. Nothing was tried with a key, and nothing here is decided.

## What we have

**Reads, 53:** Get health, Get site health, Get site, Get controller, List events, List alarms, List devices, Get device, List ports, Get device stats, List rogue aps, List networks, Get network, List wlans, Get wlan, List port forwards, Get port forward, List firewall rules, Get firewall rule, List firewall groups, Get firewall group, List firewall policies, Get firewall policy, List port profiles, Get port profile, List wlan groups, Get wlan group, List user groups, Get user group, List radius profiles, Get radius profile, List radius accounts, Get radius account, List routes, Get route, List dynamic DNS, List settings, Get settings, List DNS names, List dpi apps, Get dpi app, List dpi groups, Get dpi group, List clients, List known clients, Get client, List guests, List reservations, Get reservation, List vouchers, Get voucher, Get site dpi, Get client dpi.

**Writes, 28,** with the careful words in brackets: Restart device (Takes the network offline), Power cycle port (Cuts the power), Create firewall policy (Changes who gets in), Switch firewall policy (Changes who gets in), Delete firewall policy (Changes who gets in), Create port forward (Opens your network), Update port forward (Opens your network), Delete port forward (Can't be undone), Switch wlan (Takes the network offline), Change wlan password (Locks devices out), Create DNS name (Changes a live address), Delete DNS name (Takes an address offline), Set port profile (Can cut devices off), Set port power (Cuts the power), Update device (Takes the network offline), Rename device, Set device light, Locate device, Block client (Locks a device out), Unblock client (Lets a device in), Reconnect client (Cuts a device off), Authorize guest (Lets somebody in), End guest access (Locks somebody out), Set fixed IP (Can cut devices off), Remove fixed IP (Can cut devices off), Rename client (Replaces what's there), Create vouchers (Lets somebody in), Delete voucher (Can't be undone).

**Two ways in:** the official API, and the one that UniFi's own app uses. That second one isn't documented, and an update can break it. Our tools use 40 of its addresses, such as those for port forwards, clients and events.

## What the API has beyond that

**How to read it:** "3 of 5" means that our tools use 3 of the 5 calls in that area.

| Area                                              | We use                 | What it could do                                                                                                  | Pick                                                                                                     |
| ------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Names at home (DNS)**                           | 3 of 5, 3 unofficial   | List, make, delete. New: change where a name leads                                                                | **Add.** A runner that moves a service has to delete the name and make it again today                    |
| **Internet connections and VPN**                  | 0 of 3, 3 unofficial   | New: see each internet connection and each VPN. Also: old speed tests                                             | **Add.** Only looking. "Is it us or the internet?" is the first question when a site at home is down     |
| **Backups and updates of the console**            | 9 unofficial           | New: see when the last backup was made. Also: make and download one, update or restart the console                | **Add.** Only seeing the date. A backup has every password in it, and a restart takes everything offline |
| **Firewall**                                      | 6 of 13, 7 unofficial  | List, make, switch and delete policies. Also: change their order, make zones, turn on the protection from attacks | **Have it.** Order and zones: a wrong one cuts off the machine at home, or opens it                      |
| **Lists of addresses and rules inside a network** | 0 of 12                | Rules by device, and named lists of ports and addresses                                                           | **Only if he uses it.** For big networks                                                                 |
| **Port forwards**                                 | 2 unofficial           | List, make, change, delete                                                                                        | **Have it.** Complete                                                                                    |
| **Networks**                                      | 1 of 6, 5 unofficial   | List them with their settings, and routes. Also: make, change and delete one                                      | **Better not.** A mistake there takes the whole house offline                                            |
| **Wi-Fi**                                         | 3 of 5, 17 unofficial  | List, turn on and off, new password, foreign ones nearby. Also: make and delete one, choose channels              | **Have it.** Covers the usual                                                                            |
| **Devices**                                       | 4 of 9, 34 unofficial  | List, restart, update, rename, light, power of a port. Also: take in a new one, throw one out                     | **Have it.** Taking one in happens when he stands next to it. Throwing one out wipes it                  |
| **Switches together**                             | 0 of 6, 1 unofficial   | See which switches or ports work as one                                                                           | **Only if he uses it.** For big networks                                                                 |
| **Clients**                                       | 2 of 3, 29 unofficial  | List, block, reconnect, name, fixed address. Also: forget one, see where one was connected before                 | **Have it.** Covers the usual                                                                            |
| **Guests and vouchers**                           | 4 of 11, 14 unofficial | List, let in, make and delete vouchers. Also: a Wi-Fi password for one guest                                      | **Have it.** Covers the usual                                                                            |
| **Numbers over time**                             | 17 unofficial          | Traffic now, per app. Also: traffic per hour, day or month, for the site, an access point or a client             | **Only if he uses it.** Beszel has this for the machines that he builds on                               |
| **Events and alarms**                             | 5 unofficial           | List them. Also: mark alarms as seen                                                                              | **Have it.** A runner needs to see them, not to put them away                                            |
| **State of everything**                           | 1 of 6, 5 unofficial   | See how the network is doing                                                                                      | **Have it.** Complete                                                                                    |
| **RADIUS and dynamic DNS**                        | 8 unofficial           | See them, without passwords. Also: make, change and delete                                                        | **Only if he uses it.** Looking is there. RADIUS accounts let somebody in                                |
| **Settings of the site**                          | 13 unofficial          | See them. Also: change country, time, how the console is reached                                                  | **Better not.** One wrong setting locks him out of his console                                           |
| **People who manage it**                          | 8 unofficial           | Invite, change and remove admins                                                                                  | **Never.** Lets somebody in, or locks him out                                                            |

"14 unofficial" means that a list made by others has 14 things that the undocumented way can do there. Some of them are official by now too. There are 180 in all, and that list may have gaps. How many of those we use isn't counted, because the two lists cut things up differently.

## What I'd add

| Tool                                  | Column | Careful words          | Needs                            |
| ------------------------------------- | ------ | ---------------------- | -------------------------------- |
| Change where a name at home leads     | Writes | Changes a live address | nothing                          |
| See the internet connections and VPNs | Reads  | none                   | nothing                          |
| See when the last backup was made     | Reads  | none                   | the unofficial part. Try it once |

**When:** Tools that only look can come now. What changes something comes once workers have sign-ins of their own, [step 5](../../roadmap.md#by-hand-in-this-order). That's in [the decisions](../../decisions.md#december-25-2026), as Claude's pick.

**Rights:** the key that he made can do all of this already.

**What our tools refuse,** a new one refuses too: whatever would take the machine at home off the network. Changing a name can do that when it's the name that this machine uses.

**DNS always waits for him,** also at home. So changing a name belongs on **Ask**, where new agents have it anyway.

## What would help runners most

Three, because the rest is there.

|     | Tool                                      | Without it                                                                                                           |
| --- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 1   | **Change where a name at home leads**     | A runner deletes the name and makes it again. In between, the service can't be reached, and each of the two asks him |
| 2   | **See the internet connections and VPNs** | He opens UniFi to see whether the internet is down, or a VPN                                                         |
| 3   | **See when the last backup was made**     | He looks it up in UniFi before a runner changes something at home                                                    |

What's left to him follows from what our tools can't do. Nobody asked him yet how often it happens.

## How this was counted

- **Our side:** a script ran each of the 81 tools in our own tests, against the pretend UniFi, and wrote down every call. It then looked each one up in the description.
- **Official:** UniFi's own OpenAPI description of the Network app, version 11.1.65, the newest on developer.ui.com. His console may run an older one, with fewer calls. One count for each path and method.
- **Unofficial:** the functions of `Art-of-WiFi/UniFi-API-client` on GitHub that ask the console something, counted by a script.
