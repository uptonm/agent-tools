import { BrandMark, Icon } from "@agent-tools/design-kit";
import { providerOf } from "../../../../design/worker-provider";
import { Name } from "../../../untrusted";
import styles from "./one.module.css";

export function ProviderModel({
  name,
  modelId,
  provider,
}: {
  name: string;
  modelId?: string | undefined;
  provider?: string | undefined;
}) {
  const [instance, model] = (modelId ?? name).split("/", 2);
  const named = providerOf(provider?.replace(/-workers$/iu, "") ?? "");
  const source = named.mark ? named : providerOf(model ? (instance ?? "") : "");
  return (
    <span className={styles.model}>
      {source.mark ? (
        <BrandMark
          src={`/logos/providers/${source.mark}.svg`}
          name={source.name}
          size={14}
          mono={source.mono}
        />
      ) : (
        <Icon name="bot" size={14} />
      )}
      <Name text={modelId ? name : (model ?? name)} />
    </span>
  );
}
