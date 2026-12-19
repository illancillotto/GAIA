from app.core.database import Base
from app.modules.ruolo.portal_access_models import RuoloTaxpayerPortalAccess
from app.modules.ruolo.parcel_control_models import (
    ParcelControlAudit,
    ParcelControlCase,
    ParcelControlIndex,
    ParcelControlProposal,
    ParcelControlState,
)
from app.modules.ruolo.registered_mail_document_models import RegisteredMailDocument
from app.modules.catasto.verifiche.models import (
    CatAccorpamento,
    CatVerificaTerritoriale,
    CatVerificaTerritorialeEvento,
)
from app.models.application_user import ApplicationUser
from app.models.application_user_password_reset import ApplicationUserPasswordResetToken
from app.models.user_presence import UserPresence
from app.models.operator_invitation import OperatorInvitation
from app.models.bonifica_oristanese import BonificaOristaneseCredential
from app.models.capacitas import (
    CapacitasAnagraficaHistoryImportJob,
    CapacitasCredential,
    CapacitasDomandeIrrigueAutoSyncState,
    CapacitasDomandeIrrigueSyncJob,
    CapacitasInCassSyncJob,
    CapacitasParticelleSyncJob,
    CapacitasTerreniSyncJob,
)
from app.models.posta_online import PostaOnlineCredential, PostaOnlineRegisteredMailSyncJob
from app.models.wc_sync_job import WCSyncJob
from app.modules.catasto.models import (
    CatAdeAlignmentAuditChange,
    CatAdeAlignmentAuditRun,
    CatAdeParticella,
    CatAdeSyncRun,
    CatCapacitasCertificato,
    CatDeliveryPointsImportConfig,
    CatDeliveryPointsImportJob,
    CatCapacitasGridRow,
    CatCapacitasGridSnapshot,
    CatCapacitasIntestatario,
    CatCapacitasTerrenoDetail,
    CatCapacitasTerrenoRow,
    CatConsorzioOccupancy,
    CatConsorzioUnit,
    CatConsorzioUnitSegment,
    CatDomandaIrrigua,
    CatDomandaIrriguaParticella,
    CatIndiceOverviewSnapshot,
    CatGisSavedSelection,
    CatGisSavedSelectionItem,
    CatUtenzaIntestatario,
)
from app.modules.accessi.org_structure import OrgStructureAssignment
from app.modules.accessi.wc_org_charts import WCOrgChart, WCOrgChartEntry
from app.modules.organigramma.models import (
    OrgAssignment,
    OrgChangeEvent,
    OrgDraft,
    OrgRevision,
    OrgRevisionAssignment,
    OrgRevisionUnit,
    OrgSourceLink,
    OrgUnit,
    OrgVisibilityOverride,
)
from app.modules.inventory.models import WarehouseRequest
from app.modules.dotazioni.models import DotazioneAsset, DotazioneCustody, DotazioneEvent
from app.modules.posta.models import PostaMailbox, PostaMessage
from app.modules.elaborazioni.telemetry_models import SisterPortalEvent
from app.modules.presenze.inaz_hr_models import InazHrCredential
from app.modules.presenze.ended_employment_models import PresenzeEndedEmployment
from app.modules.presenze.previous_employment_models import PresenzePreviousEmployment
from app.modules.presenze.team_organization_models import PresenzeTeamOrganization
from app.modules.presenze.mapping_audit import PresenzeCollaboratorMappingAudit
from app.modules.presenze.dashboard_models import PresenzeDashboardSnapshot
from app.modules.presenze.shift_worker_models import PresenzeShiftAssignment
from app.modules.presenze.models import (
    OrganizationTeam,
    OrganizationTeamMembership,
    OrganizationTeamSupervisorAssignment,
    PresenzeCollaborator,
    PresenzeBankHoursAdjustment,
    PresenzeBankHoursGuidanceConfig,
    PresenzeBankHoursGuidanceConfigRevision,
    PresenzeCredential,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
    PresenzeEventSummary,
    PresenzeImportJob,
    PresenzeSupervisorAssignment,
    PresenzeSyncJob,
)
from app.modules.presenze.whatsapp_models import (
    PresenzeAnomalyEmail,
    PresenzeNoticeContact,
    PresenzeWhatsAppConfig,
    PresenzeWhatsAppMessage,
    PresenzeWhatsAppNotifiedDay,
    PresenzeWhatsAppOptOut,
)
from app.modules.operazioni.models.wc_area import WCArea
from app.modules.operazioni.models.wc_operator import WCOperator
from app.modules.operazioni.models.vehicles import WCRefuelEvent
from app.modules.riordino.models import (
    RiordinoAppeal,
    RiordinoBlock,
    RiordinoBlockAssignment,
    RiordinoBlockParcelSnapshot,
    RiordinoChecklistItem,
    RiordinoDocument,
    RiordinoDocumentTypeConfig,
    RiordinoEvent,
    RiordinoGisLink,
    RiordinoIssue,
    RiordinoIssueTypeConfig,
    RiordinoNotification,
    RiordinoParcelLink,
    RiordinoPartyLink,
    RiordinoPhase,
    RiordinoPractice,
    RiordinoRegisteredMailLink,
    RiordinoStep,
    RiordinoStepTemplate,
    RiordinoTask,
)
from app.modules.utenze.models import (
    AnagraficaAuditLog,
    AnagraficaCompany,
    AnagraficaDocument,
    AnagraficaImportJob,
    AnagraficaImportJobItem,
    AnagraficaPaymentNotice,
    AnagraficaPerson,
    AnagraficaPersonSnapshot,
    AnagraficaSubject,
    AnagraficaVisuraRoutingAnomaly,
    BonificaUserStaging,
)
from app.modules.elaborazioni.step.models import (
    StepContribuente,
    StepCredential,
    StepDocumento,
    StepObservation,
    StepPagamento,
    StepRuoloLink,
    StepSyncJob,
    StepTributo,
)
from app.modules.ruolo.notice_cumulative_models import (
    CumulativeNotice, CumulativePosition, CumulativeQualification, CumulativeRecipient,
)
from app.modules.ruolo.notice_import_models import NoticeImportBatch, NoticeImportRow
from app.modules.ruolo.notice_draft_models import NoticeDraft
from app.modules.ruolo.crea_avviso.models import (
    RuoloCreatedNotice,
    RuoloDistrictChange,
    RuoloNoticeRate,
)
from app.modules.ruolo.pratiche.models import (
    RuoloEuribor, RuoloPratica, RuoloPraticaEvento, RuoloPraticaRiga, RuoloPraticheParametri,
)
from app.modules.ruolo.notice_confirmation_models import NoticeGenerationConfirmation
from app.modules.ruolo.notice_revision_models import NoticeGenerationRevision
from app.modules.ruolo.payer_assignment_models import RuoloTributiPayerAssignment
from app.modules.ruolo.poste_dispatch_models import (
    PosteDispatchEvent, PosteDispatchItem, PosteDispatchLot,
)
from app.modules.ruolo.scarichi.models import (
    ScarichiArea, ScarichiAudit, ScarichiImport, ScarichiIndex, ScarichiNotice,
    ScarichiNoticePosition, ScarichiPayer, ScarichiRun, ScarichiRunPayer, ScarichiYear,
)
from app.modules.ruolo.notice_register_models import (
    NoticeDocument, NoticePosition, NoticeAttempt, NoticeEvidence,
    NoticeNotification, NoticeRecovery, NoticeAudit,
)
from app.modules.ruolo.models import (
    RuoloAvviso,
    RuoloImportJob,
    RuoloParticella,
    RuoloPartita,
    RuoloTributiAvvisoStatus,
    RuoloTributiCalculationPolicy,
    RuoloTributiNote,
    RuoloTributiPayment,
    RuoloTributiPaymentImportJob,
    RuoloTributiPostaOnlineImportJob,
    RuoloTributiRegisteredMail,
    RuoloTributiReminder,
    RuoloTributiTemplate,
    RuoloTributiYearManager,
)
from app.modules.wiki.models import (
    WikiChunk,
    WikiConversationDailyMetric,
    WikiConversation,
    WikiConversationEvent,
    WikiConversationGovernanceConfig,
    WikiConversationMetricsBackfillJob,
    WikiConversationMessage,
    WikiRequest,
    WikiRequestArtifact,
    WikiTelemetryDailyMetric,
    WikiTelemetryPeriodMetric,
    WikiToolAuditLog,
)
from app.modules.utenze.anpr.models import AnprCheckLog, AnprJobRun, AnprSyncConfig
from app.models.catasto import (
    CatastoBatch,
    CatastoCaptchaLog,
    CatastoComune,
    CatastoConnectionTest,
    CatastoCredential,
    CatastoCredentialLease,
    CatastoDocument,
    CatastoSisterExtraction,
    CatastoSisterHistoryEvent,
    CatastoSisterOwner,
    CatastoSisterParcel,
    CatastoVisuraRequest,
)
from app.models.effective_permission import EffectivePermission
from app.models.nas_group import NasGroup
from app.models.nas_user import NasUser
from app.models.permission_entry import PermissionEntry
from app.models.review import Review
from app.models.section_permission import RoleSectionPermission, Section, UserSectionPermission
from app.models.share import Share
from app.models.snapshot import Snapshot
from app.models.sync_run import SyncRun
from app.models.sync_job import SyncJob
from app.modules.network.models import (
    DeviceInventoryLink,
    DevicePosition,
    FloorPlan,
    NetworkAlert,
    NetworkDetectionWatchlist,
    NetworkDevice,
    NetworkFirewall,
    NetworkFirewallEvent,
    NetworkFirewallHourlyRollup,
    NetworkFirewallMetric,
    NetworkScan,
    NetworkScanDevice,
    NetworkSophosConfig,
    NetworkTrackedSubject,
    NetworkVpnDevice,
    NetworkVpnSession,
)
from app.modules.gis.models import (
    GisAnnotation,
    GisAuditLog,
    GisChangeRequest,
    GisLayer,
    GisLayerExport,
    GisLayerPermission,
    GisSchedaTerritoriale,
    GisShapefileImport,
)

__all__ = [
    "CatVerificaTerritoriale",
    "CatVerificaTerritorialeEvento",
    "CommunicationAccount",
    "CommunicationAttachment",
    "CommunicationAttempt",
    "CommunicationAuthorization",
    "CommunicationControl",
    "CommunicationEvent",
    "CommunicationJob",
    "CommunicationMessage",
    "CommunicationReceipt",
    "CommunicationReview",
    "CommunicationTemplate",

    "SisterPortalEvent",
    "ApplicationUser",
    "OrgStructureAssignment",
    "OrgUnit",
    "OrgAssignment",
    "OrgRevision",
    "OrgRevisionUnit",
    "OrgRevisionAssignment",
    "OrgDraft",
    "OrgChangeEvent",
    "OrgVisibilityOverride",
    "OrgSourceLink",
    "PresenzeCollaborator",
    "PresenzeBankHoursAdjustment",
    "PresenzeBankHoursGuidanceConfig",
    "PresenzeBankHoursGuidanceConfigRevision",
    "PresenzeCredential",
    "PresenzeDailyPunch",
    "PresenzeDailyRecord",
    "PresenzeEventSummary",
    "PresenzeImportJob",
    "PresenzeSupervisorAssignment",
    "PresenzeSyncJob",
    "PresenzeShiftAssignment",
    "AnagraficaAuditLog",
    "AnagraficaCompany",
    "AnagraficaDocument",
    "AnagraficaImportJob",
    "AnagraficaImportJobItem",
    "AnagraficaPaymentNotice",
    "AnagraficaPerson",
    "AnagraficaPersonSnapshot",
    "AnagraficaSubject",
    "AnagraficaVisuraRoutingAnomaly",
    "AnprCheckLog",
    "AnprJobRun",
    "AnprSyncConfig",
    "BonificaUserStaging",
    "Base",
    "BonificaOristaneseCredential",
    "CapacitasCredential",
    "CapacitasAnagraficaHistoryImportJob",
    "CapacitasDomandeIrrigueAutoSyncState",
    "CapacitasDomandeIrrigueSyncJob",
    "CapacitasInCassSyncJob",
    "CapacitasParticelleSyncJob",
    "CapacitasTerreniSyncJob",
    "CatAdeAlignmentAuditChange",
    "CatAdeAlignmentAuditRun",
    "CatAdeParticella",
    "CatAdeSyncRun",
    "CatCapacitasCertificato",
    "CatDeliveryPointsImportConfig",
    "CatCapacitasIntestatario",
    "CatCapacitasTerrenoDetail",
    "CatCapacitasTerrenoRow",
    "CatastoBatch",
    "CatastoCaptchaLog",
    "CatastoComune",
    "CatastoConnectionTest",
    "CatastoCredential",
    "CatastoCredentialLease",
    "CatastoDocument",
    "CatastoSisterExtraction",
    "CatastoSisterHistoryEvent",
    "CatastoSisterOwner",
    "CatastoSisterParcel",
    "CatastoVisuraRequest",
    "CatConsorzioOccupancy",
    "CatConsorzioUnit",
    "CatConsorzioUnitSegment",
    "CatDomandaIrrigua",
    "CatDomandaIrriguaParticella",
    "CatIndiceOverviewSnapshot",
    "CatGisSavedSelection",
    "CatGisSavedSelectionItem",
    "CatUtenzaIntestatario",
    "DeviceInventoryLink",
    "DevicePosition",
    "EffectivePermission",
    "FloorPlan",
    "NasGroup",
    "OperatorInvitation",
    "NasUser",
    "NetworkAlert",
    "NetworkDetectionWatchlist",
    "NetworkDevice",
    "NetworkFirewall",
    "NetworkFirewallEvent",
    "NetworkFirewallHourlyRollup",
    "NetworkFirewallMetric",
    "NetworkScan",
    "NetworkScanDevice",
    "NetworkSophosConfig",
    "NetworkTrackedSubject",
    "GisAnnotation",
    "GisAuditLog",
    "GisChangeRequest",
    "GisLayer",
    "GisLayerExport",
    "GisLayerPermission",
    "GisSchedaTerritoriale",
    "GisShapefileImport",
    "PermissionEntry",
    "Review",
    "StepContribuente",
    "StepCredential",
    "StepDocumento",
    "StepObservation",
    "StepPagamento",
    "StepRuoloLink",
    "StepSyncJob",
    "StepTributo",
    "RuoloAvviso",
    "ParcelControlAudit",
    "ParcelControlCase",
    "ParcelControlIndex",
    "ParcelControlProposal",
    "ParcelControlState",
    "RegisteredMailDocument",
    "RuoloImportJob",
    "RuoloParticella",
    "RuoloPartita",
    "RuoloTributiAvvisoStatus",
    "RuoloTributiCalculationPolicy",
    "RuoloTributiNote",
    "RuoloTributiPayment",
    "RuoloTributiPaymentImportJob",
    "RuoloTributiReminder",
    "RuoloTributiTemplate",
    "RuoloTributiYearManager",
    "RiordinoAppeal",
    "RiordinoBlock",
    "RiordinoBlockAssignment",
    "RiordinoBlockParcelSnapshot",
    "RiordinoChecklistItem",
    "RiordinoDocument",
    "RiordinoDocumentTypeConfig",
    "RiordinoEvent",
    "RiordinoGisLink",
    "RiordinoIssue",
    "RiordinoIssueTypeConfig",
    "RiordinoNotification",
    "RiordinoParcelLink",
    "RiordinoPartyLink",
    "RiordinoPhase",
    "RiordinoPractice",
    "RiordinoStep",
    "RiordinoStepTemplate",
    "RiordinoTask",
    "RoleSectionPermission",
    "Section",
    "UserSectionPermission",
    "WarehouseRequest",
    "WCArea",
    "WCRefuelEvent",
    "WCOrgChart",
    "WCOrgChartEntry",
    "WCOperator",
    "WCSyncJob",
    "WikiChunk",
    "WikiConversationDailyMetric",
    "WikiConversation",
    "WikiConversationEvent",
    "WikiConversationGovernanceConfig",
    "WikiConversationMetricsBackfillJob",
    "WikiConversationMessage",
    "WikiRequest",
    "WikiTelemetryDailyMetric",
    "WikiTelemetryPeriodMetric",
    "WikiToolAuditLog",
    "Share",
    "Snapshot",
    "SyncRun",
    "SyncJob",
]
from app.modules.communications.models import (
    CommunicationAccount,
    CommunicationAttachment,
    CommunicationAttempt,
    CommunicationAuthorization,
    CommunicationControl,
    CommunicationEvent,
    CommunicationJob,
    CommunicationMessage,
    CommunicationReceipt,
    CommunicationReview,
    CommunicationTemplate,
)

from app.modules.utenze.contact_models import AnagraficaElectronicContact

from app.modules.elaborazioni.capacitas.incremental.models import (
    IncrementalChange,
    IncrementalCycle,
    IncrementalHead,
)
