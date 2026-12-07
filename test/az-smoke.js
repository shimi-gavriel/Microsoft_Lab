/* Runs every az command and the main Az cmdlets against the sandbox and fails on internal errors. */
const h = require('./harness.js');
const PSX = h.PSX, AZ = global.AZ;
let fails = 0, count = 0;
function shell(st) { const env = AZ.shell.makeEnv(st); const I = new PSX.Interp(env); I.cwd = '/home/shimi'; AZ.shell.setup(I); return I; }
function run(I, src, expectErr) {
  count++;
  const r = I.run(src); const lines = PSX.render(r.display, { concise: true });
  const text = lines.map(l => (l.cls === 'err' ? 'E| ' : l.cls === 'note' ? 'N| ' : l.cls === 'warn' ? 'W| ' : '   ') + l.text).join('\n');
  const internal = /שגיאה פנימית|TypeError|ReferenceError|undefined is not|Cannot read prop/.test(text);
  const hasErr = lines.some(l => l.cls === 'err');
  if (internal || (!expectErr && hasErr) || (expectErr === true && !hasErr)) { fails++; console.log('FAIL: ' + src + '\n' + text.split('\n').slice(0, 14).join('\n') + '\n'); }
  return text;
}
const st = AZ.envs.sandbox({ now: Date.parse('2026-10-25T08:00:00Z') });
const I = shell(st);
const S = st.sub.id, RGA = `/subscriptions/${S}/resourceGroups/RG-APP`;
const vmApp = AZ.find(st, AZ.T.vm, 'vm-app01').id, vmWeb = AZ.find(st, AZ.T.vm, 'vm-web01').id;
const law = AZ.find(st, AZ.T.law, 'law-contoso'), dcr = AZ.find(st, AZ.T.dcr, 'dcr-linux-perf'), sa = AZ.find(st, AZ.T.sa, 'stcontosodata');
const AZCMDS = [
  'az', 'az --version', 'az version', 'az account show', 'az account list -o table', 'az account set -s Contoso-Prod',
  'az group list -o table', 'az group show -n RG-APP', 'az resource list -g RG-APP -o table', 'az group list --tag CostCenter -o table', `az tag list --resource-id ${RGA}`, `Get-AzTag -ResourceId ${RGA}`,
  'az lock list -o table', 'az lock list -g RG-DATA', 'az lock show -n lock-data-nodelete -g RG-DATA',
  'az role assignment list -o table', 'az role assignment list --all -o table', 'az role assignment list --assignee dana@contosolab.onmicrosoft.com --all --include-groups -o table', 'az role assignment list -g RG-APP --include-inherited -o table', 'az role definition list -n Reader -o table',
  'az ad user list -o table', 'az ad user show --id dana@contosolab.onmicrosoft.com', 'az ad signed-in-user show', 'az ad group list -o table', 'az ad group show -g grp-app-devops', 'az ad group member list -g grp-app-devops -o table', 'az ad group member check -g grp-app-devops --member-id dana@contosolab.onmicrosoft.com', 'az ad sp list -o table',
  'az policy assignment list -o table', 'az policy assignment list -g RG-APP --disable-scope-strict-match -o table', 'az policy assignment show -n require-costcenter-tag -g RG-APP', 'az policy exemption list',
  'az vm list -o table', 'az vm list -d -o table', 'az vm show -g RG-APP -n vm-app01 --query hardwareProfile', 'az vm get-instance-view -g RG-APP -n vm-app01 --query instanceView.vmAgent.statuses', 'az vm list-usage -l westeurope -o table', 'az vm list-sizes -l westeurope -o table', 'az vm boot-diagnostics get-boot-log -g RG-APP -n vm-app01',
  'az vm run-command invoke -g RG-APP -n vm-app01 --command-id RunShellScript --scripts "ss -tlnp; systemctl status orders-api; cat /etc/fstab; top -bn1 | head -12"',
  'az vm extension list -g RG-APP --vm-name vm-app01 -o table', 'az vm extension show -g RG-APP --vm-name vm-app01 -n AzureMonitorLinuxAgent --instance-view', 'az vm identity show -g RG-APP -n vm-app01', 'az disk list -g RG-APP -o table',
  'az network vnet list -o table', 'az network vnet show -g RG-NETWORK -n vnet-hub', 'az network vnet subnet list -g RG-NETWORK --vnet-name vnet-spoke-app -o table', 'az network vnet subnet show -g RG-NETWORK --vnet-name vnet-spoke-app -n snet-app', 'az network vnet peering list -g RG-NETWORK --vnet-name vnet-hub -o table', 'az network vnet peering show -g RG-NETWORK --vnet-name vnet-hub -n hub-to-spoke-app',
  'az network nic list -g RG-APP -o table', 'az network nic show -g RG-APP -n vm-app01-nic', 'az network nic list-effective-nsg -g RG-APP -n vm-app01-nic', 'az network nic show-effective-route-table -g RG-APP -n vm-web01-nic -o table',
  'az network nsg list -o table', 'az network nsg show -g RG-NETWORK -n nsg-web', 'az network nsg rule list -g RG-NETWORK --nsg-name nsg-app --include-default -o table', 'az network nsg rule show -g RG-NETWORK --nsg-name nsg-app -n Allow-8080-From-Web',
  'az network public-ip list -o table', 'az network public-ip show -g RG-APP -n vm-web01-pip', 'az network route-table list -o table', 'az network private-endpoint list -o table', 'az network private-endpoint show -g RG-DATA -n pe-stcontosodata-blob',
  'az network private-dns zone list -o table', 'az network private-dns zone show -g RG-NETWORK -n privatelink.blob.core.windows.net', 'az network private-dns link vnet list -g RG-NETWORK -z privatelink.blob.core.windows.net -o table', 'az network private-dns record-set a list -g RG-NETWORK -z privatelink.blob.core.windows.net -o table', 'az network private-dns record-set a show -g RG-NETWORK -z privatelink.blob.core.windows.net -n stcontosodata',
  'az network lb list -o table', 'az network lb show -g RG-APP -n lb-web', 'az network lb probe list -g RG-APP --lb-name lb-web -o table', 'az network lb probe show -g RG-APP --lb-name lb-web -n probe-https', 'az network lb rule list -g RG-APP --lb-name lb-web -o table', 'az network lb address-pool list -g RG-APP --lb-name lb-web',
  `az network watcher test-connectivity -g RG-APP --source-resource vm-app01 --dest-address stcontosodata.blob.core.windows.net --dest-port 443`, 'az network watcher test-ip-flow -g RG-APP --vm vm-web01 --direction Inbound --protocol TCP --local 10.10.1.4:22 --remote 198.51.100.24:50000 -o table', 'az network watcher show-next-hop -g RG-APP --vm vm-app01 --source-ip 10.10.2.4 --dest-ip 192.168.10.10 -o table',
  'az storage account list -o table', 'az storage account show -n stcontosodata', 'az storage account keys list -n stcontosodata -g RG-DATA -o table', 'az storage account network-rule list -n stcontosodata -g RG-DATA', 'az storage share-rm list -g RG-DATA --storage-account stcontosodata -o table',
  'az monitor activity-log list -g RG-APP --offset 2d -o table', 'az monitor activity-log list --offset 2d --query "[].{time:eventTimestamp, op:operationName.value, status:status.value}" -o table',
  `az monitor metrics list --resource ${vmApp} --metric "Percentage CPU" --interval PT5M --aggregation Average Maximum -o table`, `az monitor metrics list-definitions --resource ${vmApp} -o table`,
  'az monitor metrics alert list -o table', 'az monitor metrics alert show -g RG-MON -n alert-cpu-vm-app01', 'az monitor action-group list -o table', 'az monitor action-group show -g RG-MON -n ag-ops',
  `az monitor diagnostic-settings list --resource ${sa.id}`, 'az monitor log-analytics workspace list -o table', 'az monitor log-analytics workspace show -g RG-MON -n law-contoso',
  `az monitor log-analytics query -w ${law.customerId} --analytics-query "Heartbeat | summarize LastSeen = max(TimeGenerated) by Computer" -o table`, `az monitor log-analytics query -w ${law.customerId} --analytics-query "Perf | where CounterName == '% Processor Time' | top 3 by CounterValue desc" -o table`,
  'az monitor data-collection rule list -o table', 'az monitor data-collection rule show -g RG-MON -n dcr-linux-perf', `az monitor data-collection rule association list --resource ${vmApp} -o table`,
  'az backup vault list -o table', 'az backup item list -g RG-BACKUP -v rsv-contoso -o table', 'az backup job list -g RG-BACKUP -v rsv-contoso -o table',
  'az webapp list -o table', 'az webapp show -g RG-WEB -n app-orders --query state', 'az webapp log tail -g RG-WEB -n app-orders', 'az webapp config show -g RG-WEB -n app-orders', 'az webapp config appsettings list -g RG-WEB -n app-orders -o table', 'az webapp config appsettings list -g RG-WEB -n app-orders --slot staging -o table', 'az webapp identity show -g RG-WEB -n app-orders', 'az webapp deployment slot list -g RG-WEB -n app-orders -o table',
  'az keyvault list -o table', 'az keyvault show -n kv-contoso-prod',
  'az vm list --help', 'az network --help', 'az storage account --help',
];
for (const c of AZCMDS) run(I, c);
/* expected errors */
const EXPECT_ERR = ['az vm lis', 'az vm list --bogus 1', 'az vm show -g RG-APP', 'az storage container list --account-name stcontosodata', 'az keyvault secret list --vault-name kv-contoso-prod', 'az group delete -n RG-DATA', 'az vm create -g RG-APP -n vm-x --image Ubuntu2204 --size Standard_B2s', 'az role assignment create --assignee yossi@contosolab.onmicrosoft.com --role Reader', 'az storage container list --account-name stcontosodata --auth-mode login -o table', 'az vm create -g RG-APP -n vm-x2 --image Ubuntu2204 --size Standard_B1s --vnet-name vnet-spoke-app --subnet snet-app --tags CostCenter=1'];
EXPECT_ERR.push('az storage account update -g RG-DATA -n stcontosodata --sku Standard_ZRS', 'az storage account update -g RG-DATA -n stcontosodata --sku Premium_LRS', 'az storage account update -g RG-DATA -n stcontosodata --sku Standard_XYZ', 'az storage account migration show --account-name stcontosodata -g RG-DATA', 'az storage account migration start --account-name stcontosodata -g RG-DATA --sku Standard_GRS', `az tag update --resource-id ${RGA} --operation Bogus --tags a=b`, 'az tag list');
for (const c of EXPECT_ERR) run(I, c, true);
/* writes */
const WRITES = [
  'az network nsg rule create -g RG-NETWORK --nsg-name nsg-web -n Allow-HTTP --priority 120 --direction Inbound --access Allow --protocol Tcp --source-address-prefixes Internet --destination-port-ranges 80',
  'az network nsg rule update -g RG-NETWORK --nsg-name nsg-web -n Allow-HTTP --source-address-prefixes 203.0.113.0/24',
  'az network nsg rule delete -g RG-NETWORK --nsg-name nsg-web -n Allow-HTTP',
  'az vm restart -g RG-APP -n vm-web02', 'az vm deallocate -g RG-APP -n vm-web02', 'az vm start -g RG-APP -n vm-web02',
  'az role assignment create --assignee yossi@contosolab.onmicrosoft.com --role Reader --scope ' + RGA.replace('RG-APP', 'RG-WEB'),
  'az lock create -n tmp-lock -t ReadOnly -g RG-WEB', 'az lock delete -n tmp-lock -g RG-WEB',
  'az storage account network-rule add -g RG-DATA -n stcontosodata --ip-address 203.0.113.45', 'az storage account network-rule remove -g RG-DATA -n stcontosodata --ip-address 203.0.113.45',
  'az network vnet peering update -g RG-NETWORK --vnet-name vnet-hub -n hub-to-spoke-app --set allowForwardedTraffic=true',
  `az vm create -g RG-APP -n vm-test01 --image Ubuntu2204 --size Standard_B1s --subnet /subscriptions/${S}/resourceGroups/RG-NETWORK/providers/Microsoft.Network/virtualNetworks/vnet-spoke-app/subnets/snet-app --public-ip-address "" --nsg "" --tags CostCenter=RD-2040`,
  'az webapp config appsettings set -g RG-WEB -n app-orders --settings FEATURE_X=on',
  'az monitor action-group update -g RG-MON -n ag-ops --add-action email noc avi@contoso.co.il',
  'az backup protection backup-now -g RG-BACKUP -v rsv-contoso -c vm-app01 -i vm-app01',
  /* tags, resource groups and redundancy */
  'az group create -n RG-TEST -l westeurope --tags CostCenter=IT-1001 Owner=dana', 'az group update -n RG-TEST --set tags.Env=Test', 'az group update -n RG-TEST --remove tags.Env',
  `az tag update --resource-id /subscriptions/${S}/resourceGroups/RG-TEST --operation Merge --tags Owner=avi`, `az tag create --resource-id /subscriptions/${S}/resourceGroups/RG-TEST --tags CostCenter=IT-1001`,
  'az storage account update -g RG-DATA -n stcontosodata --sku Standard_RAGRS', 'az storage account update -g RG-DATA -n stcontosodata --sku Standard_LRS',
  'az storage account migration start --account-name stcontosodata -g RG-DATA --sku Standard_ZRS --no-wait', 'az storage account migration show --account-name stcontosodata -g RG-DATA',
];
for (const c of WRITES) run(I, c);
/* Az PowerShell */
const PSCMDS = [
  'Get-AzContext', 'Get-AzSubscription', 'Get-AzResourceGroup', 'Get-AzResourceGroup -Name RG-APP', 'Get-AzResource -ResourceGroupName RG-APP | Select-Object Name, ResourceType',
  'Get-AzResourceLock', 'Get-AzResourceLock -ResourceGroupName RG-DATA', 'Get-AzRoleAssignment | Format-Table DisplayName, RoleDefinitionName, Scope', 'Get-AzRoleAssignment -SignInName dana@contosolab.onmicrosoft.com -ExpandPrincipalGroups', 'Get-AzRoleDefinition -Name Reader', 'Get-AzADUser', 'Get-AzADGroup', 'Get-AzADGroupMember -GroupDisplayName grp-app-devops', 'Get-AzADServicePrincipal',
  'Get-AzPolicyAssignment | Format-Table Name, Scope, EnforcementMode', 'Get-AzVM', 'Get-AzVM -ResourceGroupName RG-APP -Name vm-app01', 'Get-AzVM -ResourceGroupName RG-APP -Name vm-app01 -Status', '(Get-AzVM -ResourceGroupName RG-APP -Name vm-app01 -Status).Statuses',
  'Get-AzVMUsage -Location westeurope', 'Get-AzVMExtension -ResourceGroupName RG-APP -VMName vm-app01', 'Get-AzVMBootDiagnosticsData -ResourceGroupName RG-APP -Name vm-app01 -Linux',
  "Invoke-AzVMRunCommand -ResourceGroupName RG-APP -VMName vm-app01 -CommandId RunShellScript -ScriptString 'ss -tlnp'",
  'Get-AzVirtualNetwork -ResourceGroupName RG-NETWORK -Name vnet-spoke-app', 'Get-AzVirtualNetwork -ResourceGroupName RG-NETWORK -Name vnet-spoke-app | Get-AzVirtualNetworkSubnetConfig -Name snet-app', 'Get-AzVirtualNetworkPeering -VirtualNetworkName vnet-hub -ResourceGroupName RG-NETWORK',
  'Get-AzNetworkSecurityGroup -ResourceGroupName RG-NETWORK -Name nsg-app', 'Get-AzNetworkInterface -ResourceGroupName RG-APP -Name vm-app01-nic', 'Get-AzEffectiveNetworkSecurityGroup -NetworkInterfaceName vm-web01-nic -ResourceGroupName RG-APP', 'Get-AzEffectiveRouteTable -NetworkInterfaceName vm-app01-nic -ResourceGroupName RG-APP | Format-Table Source, State, AddressPrefix, NextHopType, NextHopIpAddress',
  'Get-AzPublicIpAddress -ResourceGroupName RG-APP', 'Get-AzPrivateEndpoint -ResourceGroupName RG-DATA', 'Get-AzPrivateDnsZone -ResourceGroupName RG-NETWORK', 'Get-AzPrivateDnsVirtualNetworkLink -ResourceGroupName RG-NETWORK -ZoneName privatelink.blob.core.windows.net', 'Get-AzPrivateDnsRecordSet -ResourceGroupName RG-NETWORK -ZoneName privatelink.blob.core.windows.net -RecordType A',
  'Get-AzLoadBalancer -ResourceGroupName RG-APP -Name lb-web | Get-AzLoadBalancerProbeConfig', 'Get-AzNetworkWatcher',
  `$vm = Get-AzVM -ResourceGroupName RG-APP -Name vm-web01; Test-AzNetworkWatcherIPFlow -Location westeurope -TargetVirtualMachineId $vm.Id -Direction Inbound -Protocol TCP -LocalIPAddress 10.10.1.4 -LocalPort 22 -RemoteIPAddress 198.51.100.24 -RemotePort 50000`,
  `$vm = Get-AzVM -ResourceGroupName RG-APP -Name vm-app01; Test-AzNetworkWatcherConnectivity -Location westeurope -SourceId $vm.Id -DestinationAddress 192.168.20.15 -DestinationPort 443`,
  `$vm = Get-AzVM -ResourceGroupName RG-APP -Name vm-app01; Get-AzNetworkWatcherNextHop -Location westeurope -TargetVirtualMachineId $vm.Id -SourceIPAddress 10.10.2.4 -DestinationIPAddress 8.8.8.8`,
  'Get-AzStorageAccount', 'Get-AzStorageAccount -ResourceGroupName RG-DATA -Name stcontosodata | Select-Object -ExpandProperty NetworkRuleSet', 'Get-AzStorageAccountNetworkRuleSet -ResourceGroupName RG-DATA -Name stcontosodata', 'Get-AzStorageAccountKey -ResourceGroupName RG-DATA -Name stcontosodata', 'Get-AzRmStorageShare -ResourceGroupName RG-DATA -StorageAccountName stcontosodata',
  '$ctx = New-AzStorageContext -StorageAccountName stcontosodata -UseConnectedAccount; $ctx',
  "Get-AzActivityLog -ResourceGroupName RG-APP -StartTime (Get-Date).AddDays(-2) | Select-Object EventTimestamp, Caller, OperationName, Status",
  `(Get-AzMetric -ResourceId '${vmApp}' -MetricName 'Percentage CPU' -TimeGrain 00:05:00 -AggregationType Maximum).Data | Select-Object -First 3`,
  'Get-AzMetricAlertRuleV2 -ResourceGroupName RG-MON', 'Get-AzActionGroup -ResourceGroupName RG-MON', `Get-AzDiagnosticSetting -ResourceId '${sa.id}'`, 'Get-AzOperationalInsightsWorkspace', `(Invoke-AzOperationalInsightsQuery -WorkspaceId ${law.customerId} -Query 'Heartbeat | summarize count() by Computer').Results`,
  'Get-AzDataCollectionRule', `Get-AzDataCollectionRuleAssociation -ResourceUri '${vmApp}'`, '$v = Get-AzRecoveryServicesVault -ResourceGroupName RG-BACKUP -Name rsv-contoso; Get-AzRecoveryServicesBackupJob -VaultId $v.ID', '$v = Get-AzRecoveryServicesVault -ResourceGroupName RG-BACKUP -Name rsv-contoso; Get-AzRecoveryServicesBackupItem -VaultId $v.ID -BackupManagementType AzureVM -WorkloadType AzureVM',
  'Get-AzWebApp -ResourceGroupName RG-WEB -Name app-orders', '(Get-AzWebApp -ResourceGroupName RG-WEB -Name app-orders).SiteConfig.AppSettings', 'Get-AzWebAppSlot -ResourceGroupName RG-WEB -Name app-orders -Slot staging', 'Get-AzKeyVault', 'Get-AzUserAssignedIdentity', 'Get-Command -Module Az.Network | Measure-Object', 'Get-Help Get-AzVM', '$PSVersionTable.PSVersion',
  /* the get / modify / set pattern */
  'Get-AzNetworkSecurityGroup -ResourceGroupName RG-NETWORK -Name nsg-web | Add-AzNetworkSecurityRuleConfig -Name Allow-HTTP-PS -Priority 130 -Direction Inbound -Access Allow -Protocol Tcp -SourceAddressPrefix Internet -SourcePortRange * -DestinationAddressPrefix * -DestinationPortRange 80 | Set-AzNetworkSecurityGroup | Out-Null',
  'Get-AzNetworkSecurityGroup -ResourceGroupName RG-NETWORK -Name nsg-web | Remove-AzNetworkSecurityRuleConfig -Name Allow-HTTP-PS | Set-AzNetworkSecurityGroup | Out-Null',
  '$nic = Get-AzNetworkInterface -ResourceGroupName RG-APP -Name vm-web02-nic; $nic.EnableIPForwarding = $true; $nic | Set-AzNetworkInterface | Out-Null',
  '$vnet = Get-AzVirtualNetwork -ResourceGroupName RG-NETWORK -Name vnet-spoke-app; Set-AzVirtualNetworkSubnetConfig -VirtualNetwork $vnet -Name snet-pe -ServiceEndpoint Microsoft.Storage | Set-AzVirtualNetwork | Out-Null',
  'Restart-AzVM -ResourceGroupName RG-APP -Name vm-web02', 'Stop-AzVM -ResourceGroupName RG-APP -Name vm-web02 -Force', 'Start-AzVM -ResourceGroupName RG-APP -Name vm-web02',
  'New-AzResourceLock -LockName tmp2 -LockLevel CanNotDelete -ResourceGroupName RG-WEB -Force', 'Remove-AzResourceLock -LockName tmp2 -ResourceGroupName RG-WEB -Force',
  "New-AzResourceGroup -Name RG-TEST2 -Location westeurope -Tag @{CostCenter='IT-1001'}", "Set-AzResourceGroup -Name RG-TEST2 -Tag @{CostCenter='IT-1001'; Owner='dana'}",
  `Update-AzTag -ResourceId /subscriptions/${S}/resourceGroups/RG-TEST2 -Tag @{Env='Test'} -Operation Merge`, `Get-AzTag -ResourceId /subscriptions/${S}/resourceGroups/RG-TEST2`, `New-AzTag -ResourceId /subscriptions/${S}/resourceGroups/RG-TEST2 -Tag @{CostCenter='IT-1001'}`,
  'Get-AzStorageAccountMigration -AccountName stcontosodata -ResourceGroupName RG-DATA',
  'nslookup app-orders.azurewebsites.net', 'curl -s -o /dev/null -w "%{http_code}" https://app-orders.azurewebsites.net/api/orders', 'nc -zv 20.71.52.18 443', 'whoami',
];
for (const c of PSCMDS) run(I, c);
const PS_EXPECT_ERR = ['Get-AzVM -ResourceGroupName RG-APP -Name nope', 'Get-ADUser shimi', 'Test-NetConnection 10.0.0.1', 'Get-AzKeyVaultSecret -VaultName kv-contoso-prod', '$ctx = New-AzStorageContext -StorageAccountName stcontosodata -UseConnectedAccount; Get-AzStorageContainer -Context $ctx', 'ssh azureuser@20.71.52.18'];
PS_EXPECT_ERR.push('Set-AzStorageAccount -ResourceGroupName RG-DATA -Name stcontosodata -SkuName Standard_GRS', 'Start-AzStorageAccountMigration -AccountName stcontosodata -ResourceGroupName RG-DATA -TargetSku Standard_GZRS -Force', 'Get-AzTag');
for (const c of PS_EXPECT_ERR) run(I, c, true);
/* a fresh sandbox for the redundancy cmdlets (the shared one already has a conversion pending) */
const I2 = shell(AZ.envs.sandbox({ now: Date.parse('2026-10-25T08:00:00Z') }));
for (const c of ['Set-AzStorageAccount -ResourceGroupName RG-DATA -Name stcontosodata -SkuName Standard_GRS', 'Start-AzStorageAccountMigration -AccountName stcontosodata -ResourceGroupName RG-DATA -TargetSku Standard_GZRS -Force -PassThru', 'Get-AzStorageAccountMigration -AccountName stcontosodata -ResourceGroupName RG-DATA']) run(I2, c);
const conv = run(I2, "az storage account show -n stcontosodata --query '{sku:sku.name, pending:accountMigrationInProgress}' -o tsv");
if (!/Standard_GRS\s+True/i.test(conv)) { fails++; console.log('FAIL: a pending conversion must not change the SKU yet\n' + conv); }
/* the terminal's confirmation matcher: destructive commands are caught, reads and help are not */
for (const c of ['az group delete -n RG-WEB --yes', 'Remove-AzResourceLock -LockName x -ResourceGroupName RG-WEB -Force', 'az network nsg rule delete -g RG-NETWORK --nsg-name nsg-web -n x', 'az vm restart -g RG-APP -n vm-web02', 'az vm resize -g RG-APP -n vm-app01 --size Standard_D2s_v5', 'az storage account keys renew -g RG-DATA -n stcontosodata --key key2', 'Stop-AzVM -ResourceGroupName RG-APP -Name vm-web02 -Force', 'az role assignment delete --assignee x --role Reader'])
  if (!AZ.destructive(c)) { fails++; console.log('FAIL: not asked to confirm: ' + c); }
for (const c of ['az vm list -o table', 'Get-AzVM', 'az network nsg rule list -g RG-NETWORK --nsg-name nsg-web', 'Get-Help Remove-AzResourceLock', 'az group delete --help', 'Remove-AzResourceGroup -Name RG-X -WhatIf', 'az vm start -g RG-APP -n vm-web02', 'az lock list'])
  if (AZ.destructive(c)) { fails++; console.log('FAIL: asked to confirm a safe command: ' + c); }
const unsafe = AZ.GENERIC_RISKS.filter(r => r.test(st, AZ.envs.sandbox({ now: Date.parse('2026-10-25T08:00:00Z') }), {})).map(r => r.id);
console.log(`${count} commands, ${fails} failures. Risk flags after writes: ${unsafe.join(', ') || 'none'}`);
process.exit(fails ? 1 : 0);
