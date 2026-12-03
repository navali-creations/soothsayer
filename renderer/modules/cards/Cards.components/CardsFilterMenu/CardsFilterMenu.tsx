import { useId } from "react";
import { FiDownload, FiMoreHorizontal, FiUpload } from "react-icons/fi";

import { HIDDEN_CARD_IMPORT_BLOCKED } from "~/main/modules/current-session/CurrentSession.dto";
import Dropdown from "~/renderer/components/Dropdown/Dropdown";
import Tooltip from "~/renderer/components/Tooltip/Tooltip";
import { useCardsSelector, useCurrentSessionSelector } from "~/renderer/store";

export const CardsFilterMenu = () => {
  const id = useId();
  const exportDescriptionId = `card-config-export-${id}`;
  const importDescriptionId = `card-config-import-${id}`;
  const isTransferring = useCardsSelector(
    (cards) => cards.isTransferringConfig,
  );
  const transferConfig = useCardsSelector(
    (cards) => cards.transferFilterConfig,
  );
  const canImport = useCardsSelector((cards) => cards.getCanImportConfig());
  const blockedReason = useCurrentSessionSelector((session) =>
    session.getHiddenCardEditBlockedReason(),
  );
  const remoteTransfer = useCurrentSessionSelector(
    (session) => session.isTransferringCardConfig,
  );

  const handleExport = () => void transferConfig("export");
  const handleImport = () => void transferConfig("import");

  return (
    <Dropdown
      ariaLabel="Hidden-card config"
      className="btn btn-sm btn-primary btn-square shrink-0"
      trigger={
        isTransferring ? (
          <span
            className="loading loading-spinner loading-xs"
            aria-hidden="true"
          />
        ) : (
          <FiMoreHorizontal size={16} aria-hidden="true" />
        )
      }
      closeOnSelect
      width="w-64"
      padding="p-0"
      contentClassName="shadow-xl shadow-black/50 [&_[popover]:not(:popover-open)]:hidden"
    >
      <ul className="menu w-full p-2">
        <li>
          <button
            type="button"
            aria-label="Export config"
            aria-describedby={exportDescriptionId}
            className="w-full justify-between gap-3 py-2"
            onClick={handleExport}
            disabled={isTransferring || remoteTransfer}
          >
            <FiUpload className="shrink-0" size={14} aria-hidden="true" />
            <span className="flex min-w-0 flex-col items-end text-right leading-tight">
              <span>Export config</span>
              <span
                id={exportDescriptionId}
                className="text-xs font-normal text-base-content/50"
              >
                Share indefinitely hidden cards
              </span>
            </span>
          </button>
        </li>
        <Tooltip
          as="li"
          className="block! w-full min-w-0"
          content={blockedReason ?? HIDDEN_CARD_IMPORT_BLOCKED}
          disableTooltip={canImport}
        >
          <button
            type="button"
            aria-label="Import config"
            aria-description={
              canImport
                ? undefined
                : (blockedReason ?? HIDDEN_CARD_IMPORT_BLOCKED)
            }
            aria-describedby={importDescriptionId}
            className="w-full justify-between gap-3 py-2"
            onClick={handleImport}
            disabled={isTransferring || remoteTransfer || !canImport}
          >
            <FiDownload className="shrink-0" size={14} aria-hidden="true" />
            <span className="flex min-w-0 flex-col items-end text-right leading-tight">
              <span>Import config</span>
              <span
                id={importDescriptionId}
                className="text-xs font-normal text-base-content/50"
              >
                Hide imported cards indefinitely
              </span>
            </span>
          </button>
        </Tooltip>
      </ul>
    </Dropdown>
  );
};
