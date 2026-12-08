# Phase F.3.1 — OFBiz Test Ledger

**Project:** OmniStore OSS ERP Foundation Audit  
**Component:** Apache OFBiz release26.11  
**Branch:** `phase-f3-security-remediation`  
**Date:** 2026-12-07  
**Auditor:** Kilo (software engineer)

---

## SHA Metadata

| SHA Type | Value |
|----------|-------|
| Application Code Tested SHA | N/A |
| OFBiz Tested SHA | `ef25fc77bbf00e28dcb1768090ce613548b7e961` |
| PR Head SHA (OmniStore) | `944ce6f5a6310a3eace5288f3a8e985378fbb331` |
| Documentation Commit SHA | `944ce6f5a6310a3eace5288f3a8e985378fbb331` |

---

## Test Ledger

| Test ID | System/Component | Requirement Covered | Test Type | Execution Command | Result | Evidence/Log | SHA Tested | Status |
|---------|-----------------|---------------------|-----------|-------------------|--------|--------------|------------|--------|
| OFBIZ-SEC-01 | `JWTManagerAssuranceTests` | S1 — JWT Manager MFA assurance token validation | Unit | `gradle test --tests "org.apache.ofbiz.webapp.control.JWTManagerAssuranceTests"` | 5/5 PASS | `build/reports/tests/test/index.html` | `ef25fc77bb` | PASS |
| OFBIZ-SEC-02 | `JWTManagerMfaSessionCleanupTests` | S1 — JWT Manager MFA session cleanup on policy error | Unit | `gradle test --tests "org.apache.ofbiz.webapp.control.JWTManagerMfaSessionCleanupTests"` | 2/2 PASS | `build/reports/tests/test/index.html` | `ef25fc77bb` | PASS |
| OFBIZ-SEC-03 | `APIAuthFilterMfaFailClosedTests` | S2 — API Auth Filter fails closed on MFA policy error | Unit | `gradle test --tests "org.apache.ofbiz.ws.rs.security.auth.APIAuthFilterMfaFailClosedTests"` | 2/2 PASS | `build/reports/tests/test/index.html` | `ef25fc77bb` | PASS |
| OFBIZ-SEC-04 | `AuthenticationResourceMfaFailClosedTests` | S3 — Auth Resource fails closed on MFA policy error | Unit | `gradle test --tests "org.apache.ofbiz.ws.rs.resources.AuthenticationResourceMfaFailClosedTests"` | 2/2 PASS | `build/reports/tests/test/index.html` | `ef25fc77bb` | PASS |
| OFBIZ-SEC-05 | `TenantDataSourceSecretProviderRuntimeTest` | S4 — Tenant DataSource Secret Provider fail-closed key resolution | Unit | `gradle test --tests "org.apache.ofbiz.base.secret.TenantDataSourceSecretProviderRuntimeTest"` | 9/9 PASS | `build/reports/tests/test/index.html` | `ef25fc77bb` | PASS |
| OFBIZ-SEC-06 | `SecurityUtilTest` | S1–S4 — File allowlist + multi-level admin permissions | Unit | `gradle test --tests "org.apache.ofbiz.security.SecurityUtilTest"` | 6/7 PASS (1 env failure) | `build/reports/tests/test/index.html` | `ef25fc77bb` | PARTIAL PASS |
| OFBIZ-REG-01 | Full OFBiz unit suite | Overall regression | Regression | `gradle test` | 1,078/1,082 PASS (4 failures NOT VERIFIED as pre-existing) | `build/reports/tests/test/index.html` | `ef25fc77bb` | PARTIAL PASS |
| OFBIZ-REG-02 | `compileJava` | Source compilation | Build | `gradle compileJava` | BUILD SUCCESSFUL | Gradle output | `ef25fc77bb` | PASS |
| OFBIZ-REG-03 | `compileTestJava` | Test source compilation | Build | `gradle compileTestJava` | BUILD SUCCESSFUL | Gradle output | `ef25fc77bb` | PASS |

---

## Failure Details

| Test ID | Test Name | Failure Message | Root Cause | Disposition |
|---------|-----------|-----------------|------------|-------------|
| OFBIZ-SEC-06 | `SecurityUtilTest.checkOfbizFileAllowListAcceptsFileUnderSymlinkedAllowedDir()` | `Files.createSymbolicLink` throws on Windows | Windows requires Administrator or Developer Mode to create symlinks | NOT VERIFIED as pre-existing (baseline comparison not executed) |
| OFBIZ-REG-01 | `TestReportPurgeServiceTest.leavesAnAbsolutePathAlone()` | Assertion failure | NOT VERIFIED as pre-existing — baseline comparison not executed | NOT VERIFIED as regression cause; outside S1–S4 scope |
| OFBIZ-REG-01 | `MrpPlanningServicesTests.testCreateMrpRunLogAndTrackerBeforeQueueingMrpDoesNotCreateRunLogWithJobSandboxId()` | Assertion failure | NOT VERIFIED as pre-existing — baseline comparison not executed | NOT VERIFIED as regression cause; outside S1–S4 scope |
| OFBIZ-REG-01 | `MrpPlanningServicesTests.testCreateMrpRunLogAndTrackerBeforeQueueingMrpCreatesQueueTimeRunLogWithoutUpdateBranch()` | Assertion failure | NOT VERIFIED as pre-existing — baseline comparison not executed | NOT VERIFIED as regression cause; outside S1–S4 scope |

---

## Not Run

| Test ID | Reason |
|---------|--------|
| OFBIZ-INT-01 | `testIntegration` requires `loadAll` data load; integration tests not executed in this phase |
| OFBIZ-PROD-01 | Production database access prohibited by task constraints |
