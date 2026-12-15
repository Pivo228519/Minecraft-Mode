package com.example.weaponmod;

import io.netty.buffer.ByteBuf;
import net.minecraft.entity.player.EntityPlayerMP;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.nbt.NBTTagList;
import net.minecraft.nbt.NBTTagString;
import net.minecraftforge.fml.common.network.simpleimpl.IMessage;
import net.minecraftforge.fml.common.network.simpleimpl.IMessageHandler;
import net.minecraftforge.fml.common.network.simpleimpl.MessageContext;

public class MessageDetach implements IMessage
{
    public String slot;

    public MessageDetach() {}

    public MessageDetach(String slot) { this.slot = slot; }

    @Override
    public void toBytes(ByteBuf buf) { net.minecraftforge.fml.common.network.ByteBufUtils.writeUTF8String(buf, slot); }

    @Override
    public void fromBytes(ByteBuf buf) { slot = net.minecraftforge.fml.common.network.ByteBufUtils.readUTF8String(buf); }

    public static class Handler implements IMessageHandler<MessageDetach, IMessage>
    {
        @Override
        public IMessage onMessage(MessageDetach message, MessageContext ctx)
        {
            EntityPlayerMP player = ctx.getServerHandler().player;
            player.getServerWorld().addScheduledTask(() -> {
                ItemStack held = player.getHeldItemMainhand();
                if (!(held.getItem() instanceof GunItem)) return;
                GunItem gun = (GunItem) held.getItem();
                AttachmentItem.Slot sl = null;
                try { sl = AttachmentItem.Slot.valueOf(message.slot); } catch (Exception e) { return; }
                String id = GunItem.getAttachmentId(held, sl);
                if (id == null) return;
                // remove from list
                NBTTagList list = GunItem.getAttachments(held);
                NBTTagList newList = new NBTTagList();
                for (int i = 0; i < list.tagCount(); i++)
                {
                    String s = list.getStringTagAt(i);
                    if (!s.startsWith(sl.name() + ":")) newList.appendTag(new NBTTagString(s));
                }
                GunItem.setAttachments(held, newList);
                // give item back
                for (Item it : ModItems.ITEMS)
                {
                    if (it instanceof AttachmentItem && ((AttachmentItem) it).getAttachmentName().equals(id))
                    {
                        player.inventory.addItemStackToInventory(new ItemStack(it));
                        break;
                    }
                }
            });
            return null;
        }
    }
}
